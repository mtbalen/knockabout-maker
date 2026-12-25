import { expect, type Page, test } from '@playwright/test'
import { choose, field, log, open, project, row, ruleAt, rulesOf, type, undo } from './helpers.ts'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const openRule = (page: Page, n: number) => page.getByRole('group', { name: `Rule ${n}, open` })
/** The rule's own menu. */
async function menu(page: Page, item: string | RegExp) {
  await page.locator('.rb-foot').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: item }).click()
}
/** The menu of one condition or action, by the start of its words. */
async function stepMenu(page: Page, words: string, item: string) {
  await page
    .getByRole('button', { name: `More for: ${words}` })
    .first()
    .click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

test.describe('changing a rule in place', () => {
  test('another Thing keeps the rest, and undo says what it was', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await openRule(page, 1).getByRole('button', { name: 'Bubble', exact: true }).click()
    await choose(page, 'Gull')
    expect((await ruleAt(page, 1)).when[0]).toMatchObject({
      test: 'copy.touches',
      with: { a: { ref: 't_gull' }, b: { ref: 't_crab' } },
    })
    await expect(undo(page)).toHaveText('Undo: change a Thing in rule 1')
    await expect(openRule(page, 1).getByRole('button', { name: 'Gull', exact: true })).toBeFocused()
    await undo(page).click()
    expect((await ruleAt(page, 1)).when[0]).toMatchObject({ with: { a: { ref: 't_bubble' } } })
  })

  test('another verb keeps both names', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, 'touches').click()
    await choose(page, 'Bubble is touching …')
    expect((await ruleAt(page, 1)).when[0]).toMatchObject({
      test: 'copy.isTouching',
      with: { a: { ref: 't_bubble' }, b: { ref: 't_crab' } },
    })
  })

  test('a click on a phrase of a closed rule opens the rule right there', async ({ page }) => {
    await open(page, 'project=beach')
    await page.locator('.rb-rule').first().getByText('10', { exact: true }).click()
    await expect(openRule(page, 1)).toBeVisible()
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveValue('10')
  })

  test('typing a number is one step, and Esc keeps it', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, '10').click()
    await field(page).fill('')
    await field(page).pressSequentially('250')
    await page.keyboard.press('Escape')
    expect((await ruleAt(page, 1)).do[1]?.with.amount).toBe(250)
    await expect(button(page, '250')).toBeFocused()
    await undo(page).click()
    expect((await ruleAt(page, 1)).do[1]?.with.amount).toBe(10)
    await expect(undo(page)).toBeDisabled()
  })

  test('a comparison changes its sign and keeps its numbers', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 2).click()
    await button(page, 'is at least').click()
    await choose(page, 'Tide is below …')
    expect((await ruleAt(page, 2)).when[0]?.id && (await ruleAt(page, 2)).when[0]).toMatchObject({
      test: 'value.compare',
      with: { left: { f: '[v_tide]' }, op: '<', right: 100 },
    })
  })

  test('the opposite, for a moment, a state and a comparison', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await stepMenu(page, 'Bubble touches', 'Say the opposite !')
    expect((await ruleAt(page, 1)).when[0]).toMatchObject({ test: 'copy.isTouching', not: true })
    await expect(page.getByRole('group', { name: 'Bubble is touching no Crab' })).toBeVisible()
    await page.keyboard.press('Escape')
    await row(page, 2).click()
    await page.locator(`[data-focus="part:${(await ruleAt(page, 2)).when[0]?.id}"]`).focus()
    await page.keyboard.press('!')
    expect((await ruleAt(page, 2)).when[0]).toMatchObject({ with: { op: '<' } })
  })

  test('parts turn off, move, double and go', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await stepMenu(
      page,
      'remove those Crabs',
      'Move down Alt ↓'.replace(
        'Alt',
        (await page.evaluate(() => /Mac/.test(navigator.platform))) ? '⌥' : 'Alt',
      ),
    )
    expect((await ruleAt(page, 1)).do.map(({ act }) => act)).toEqual(['value.add', 'copy.remove'])
    await page.locator('[data-focus^="part:"]').nth(1).focus()
    await page.keyboard.press('o')
    expect((await ruleAt(page, 1)).do[0]?.off).toBe(true)
    await page.locator('[data-focus^="part:"]').nth(1).focus()
    await page.keyboard.press('Shift+D')
    expect((await ruleAt(page, 1)).do.map(({ act }) => act)).toEqual([
      'value.add',
      'value.add',
      'copy.remove',
    ])
    await page.locator('[data-focus^="part:"]').nth(1).focus()
    await page.keyboard.press('Delete')
    expect((await ruleAt(page, 1)).do).toHaveLength(2)
  })

  test('the last condition leaves a gap, and never “always”', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await page.locator('[data-focus^="part:"]').first().focus()
    await page.keyboard.press('Delete')
    expect((await ruleAt(page, 1)).when).toMatchObject([{ test: null }])
    await expect(page.getByText('Unfinished: skipped in Play.')).toBeVisible()
  })
})

test.describe('or, inside, otherwise and one at a time', () => {
  test('“or…” makes a block of two, and taking one away ends it', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await stepMenu(page, 'Bubble touches', 'Or…')
    await type(page, 'gull tou crab')
    const [block] = (await ruleAt(page, 1)).when
    expect(block).toMatchObject({
      any: [[{ with: { a: { ref: 't_bubble' } } }], [{ with: { a: { ref: 't_gull' } } }]],
    })
    await expect(page.getByText('any of these')).toBeVisible()
    await page.getByRole('button', { name: '+ and, to the last of these' }).click()
    await type(page, 'score at least 5')
    expect((await ruleAt(page, 1)).when[0]).toMatchObject({ any: [[{}], [{}, { test: 'value.compare' }]] })
    await stepMenu(page, 'Bubble touches', `Delete this condition Del`)
    expect((await ruleAt(page, 1)).when.map((each) => 'any' in each)).toEqual([false, false])
  })

  test('a rule inside a rule acts on what the outer one picked', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await menu(page, /^Then, when/)
    await type(page, 'score at least 100')
    await expect(
      page.getByRole('group', { name: 'Already in this rule' }).getByRole('option').first(),
    ).toHaveText('Bubble')
    await type(page, 'launch crab towards bubble')
    await page.keyboard.press('Escape')
    const rule = await ruleAt(page, 1)
    expect(rule.rules).toMatchObject([
      { when: [{ test: 'value.compare' }], do: [{ act: 'copy.launchTowards' }] },
    ])
    await expect(page.getByText('Then, when')).toBeVisible()
  })

  test('otherwise belongs to the whole rule, and can be decided for each', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 3).click()
    await menu(page, /^Otherwise…/)
    await type(page, 'remove shield')
    await page.keyboard.press('Escape')
    expect(await ruleAt(page, 4)).toMatchObject({ otherwise: true, when: [], do: [{ act: 'copy.remove' }] })
    await expect(page.getByText('Otherwise, if no Gull matched')).toBeVisible()
    await page.getByRole('button', { name: 'Decide for each Gull' }).click()
    expect(await ruleAt(page, 3)).toMatchObject({
      loop: { kind: 'each', of: { ref: 't_gull' } },
      rules: [{ id: 'r_gull' }, { otherwise: true }],
    })
    await undo(page).click()
    expect(await ruleAt(page, 4)).toMatchObject({ otherwise: true })
  })

  test('for each and repeat', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await page.getByRole('button', { name: 'for each Crab', exact: true }).click()
    await expect(page.getByText(/^Runs once for each Crab picked by “Bubble touches Crab”/)).toBeVisible()
    await page.getByRole('button', { name: 'Do the whole rule one at a time' }).click()
    expect((await ruleAt(page, 1)).loop).toEqual({ kind: 'each', of: { ref: 't_crab' } })
    await expect(page.getByRole('button', { name: /^for each of .*Crabs, one at a time$/ })).toBeVisible()
    await page.getByRole('button', { name: 'Do it only once' }).click()
    expect((await ruleAt(page, 1)).loop).toBeUndefined()
    await menu(page, 'Repeat…')
    await field(page).fill('4')
    await page.keyboard.press('Enter')
    expect((await ruleAt(page, 1)).loop).toEqual({ kind: 'repeat', times: 4 })
  })

  test('a pace, from the warning about sixty times a second', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, 'touches').click()
    await choose(page, 'Bubble is touching …')
    await page.getByRole('button', { name: 'Only when it starts' }).click()
    expect((await ruleAt(page, 1)).pace).toEqual({ kind: 'once' })
    await menu(page, 'At most every…')
    await field(page).fill('0.5')
    await page.keyboard.press('Enter')
    expect((await ruleAt(page, 1)).pace).toEqual({ kind: 'atMostEvery', seconds: 0.5 })
    await page.getByRole('button', { name: 'Run it every time instead' }).click()
    expect((await ruleAt(page, 1)).pace).toBeUndefined()
  })
})

test.describe('which ones', () => {
  test('says why, and offers the nearest', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, 'those Crabs').click()
    await expect(page.getByText('Picked by “Bubble touches Crab”.')).toBeVisible()
    await page.getByRole('button', { name: 'Only the Crab nearest to…' }).click()
    await choose(page, 'Bubble')
    expect((await ruleAt(page, 1)).when[1]).toMatchObject({
      test: 'pick.nearest',
      with: { who: { ref: 't_crab' }, to: { ref: 't_bubble' } },
    })
  })
  test('the same Thing twice means the other one', async ({ page }) => {
    await open(page, 'project=beach')
    await page.getByRole('button', { name: '+ Rule' }).click()
    await choose(page, 'Crab')
    await choose(page, 'Crab touches …')
    await page.getByLabel('Stage').getByRole('button', { name: 'Crab' }).click()
    expect((await ruleAt(page, 4)).when[0]).toMatchObject({
      with: { a: { ref: 't_crab' }, b: { ref: 't_crab', as: 'other' } },
    })
    await expect(page.getByRole('option', { name: 'that Crab', exact: true })).toBeVisible()
    await expect(page.getByRole('option', { name: 'the other Crab', exact: true })).toBeVisible()
    await type(page, 'remove other crab')
    expect((await ruleAt(page, 4)).do[0]).toMatchObject({ with: { who: { ref: 't_crab', as: 'other' } } })
  })
  test('the new one, after making it; and every one, when nothing picks', async ({ page }) => {
    await open(page, 'project=beach')
    await page.getByRole('button', { name: '+ Rule' }).click()
    await type(page, 'fire pressed')
    await type(page, 'create splash bubble')
    // The list waits until it is wanted.
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option', { name: 'the new Splash', exact: true })).toBeVisible()
    await type(page, 'remove new splash')
    await type(page, 'remove crab')
    await page.keyboard.press('Escape')
    await expect(row(page, 4)).toHaveAccessibleName(
      /remove the new Splash, .*; then remove every Crab, for every Crab/,
    )
  })
})

test.describe('sums', () => {
  test('a kind message for a name that is nearly right, and nothing is lost', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, '10').click()
    await field(page).fill('Scroe / 2')
    await expect(page.locator('.rb-wrong')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(page.locator('.rb-wrong')).toContainText(
      '“Scroe” is not a name in this game. Did you mean Score?',
    )
    await expect(field(page)).toHaveAttribute('aria-invalid', 'true')
    await page.getByRole('button', { name: 'Leave it for now' }).click()
    expect((await ruleAt(page, 1)).do[1]?.with.amount).toEqual({ f: 'Scroe / 2' })
    await expect(page.getByText('Unfinished: skipped in Play.')).toBeVisible()
    await page.locator('[data-focus$=":amount"]').click()
    await expect(field(page)).toHaveValue('Scroe / 2')
    await field(page).fill('Score / 2')
    await page.keyboard.press('Enter')
    expect((await ruleAt(page, 1)).do[1]?.with.amount).toEqual({ f: '[v_score] / 2' })
  })
  test('Esc keeps a sum that is not right yet', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, '10').click()
    await field(page).fill('Scroe / 2')
    await page.keyboard.press('Escape')
    await expect(page.locator('.rb-field')).toHaveCount(0)
    expect((await ruleAt(page, 1)).do[1]?.with.amount).toEqual({ f: 'Scroe / 2' })
  })
  test('suggestions by arrow, and a function', async ({ page }) => {
    await open(page, 'project=beach')
    await row(page, 1).click()
    await button(page, '10').click()
    await field(page).fill('2 * ti')
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option', { selected: true })).toHaveText('Tide')
    await page.keyboard.press('Enter')
    await expect(field(page)).toHaveValue('2 * Tide')
    await page.keyboard.press('Enter')
    expect((await ruleAt(page, 1)).do[1]?.with.amount).toEqual({ f: '2 * [v_tide]' })
  })
  test('a new Value from the picker, as a statement', async ({ page }) => {
    await open(page, 'project=beach')
    await page.getByRole('button', { name: '+ Rule' }).click()
    await choose(page, 'a new Value…')
    await page.getByRole('radio', { name: 'Yes or no' }).click()
    await page.getByLabel('It is true that').fill('Gate is shut')
    await page.keyboard.press('Enter')
    const made = (await project(page)).values.find(({ name }) => name === 'Gate is shut')
    expect((await ruleAt(page, 4)).when[0]).toMatchObject({
      test: 'value.isYes',
      with: { value: { value: made?.id } },
    })
    await expect(page.getByRole('option', { name: 'mark that Gate is not shut', exact: true })).toBeVisible()
  })
})

test.describe('leaving a rule', () => {
  test('nothing chosen: nothing is left, and nothing to undo', async ({ page }) => {
    await open(page, 'project=beach')
    const before = await rulesOf(page)
    await page.getByRole('button', { name: '+ Rule' }).click()
    await page.keyboard.press('Escape')
    expect(await rulesOf(page)).toEqual(before)
    await expect(undo(page)).toBeDisabled()
  })
  test('half a rule is kept, and marked', async ({ page }) => {
    await open(page, 'project=beach')
    await page.getByRole('button', { name: '+ Rule' }).click()
    await choose(page, 'Gull')
    await page.keyboard.press('Escape')
    expect((await ruleAt(page, 4)).when).toMatchObject([{ test: null, with: { who: { ref: 't_gull' } } }])
    await expect(page.getByText('Unfinished: skipped in Play.')).toBeVisible()
    await expect(row(page, 4)).toHaveAccessibleName(/Unfinished/)
  })
  test('undo empties the last gap while the rule is open, and takes all of it afterwards', async ({
    page,
  }) => {
    await open(page, 'project=beach')
    await page.getByRole('button', { name: '+ Rule' }).click()
    await type(page, 'gull tou crab')
    await type(page, 'remove crab')
    await undo(page).click()
    expect((await ruleAt(page, 4)).do).toMatchObject([{ act: null }])
    await expect(field(page)).toBeFocused()
    await type(page, 'remove gull')
    await page.keyboard.press('Escape')
    await expect(undo(page)).toHaveText('Undo: add a rule')
    await undo(page).click()
    expect(await rulesOf(page)).toHaveLength(3)
  })
})

test('a Look: from the beginning, and how fast it plays', async ({ page }) => {
  await open(page, 'project=moth')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'scene starts')
  await type(page, 'show flutter crumb')
  await type(page, 'play crumb look speed')
  await page.keyboard.press('Escape')
  await expect(row(page, 5)).toHaveAccessibleName(
    /do show Flutter on Crumb, .*; then play Crumb's Look at 150% speed/,
  )
  await row(page, 5).click()
  await stepMenu(page, 'show', 'More settings')
  await button(page, 'unless it already shows').click()
  await choose(page, 'from the beginning')
  expect((await ruleAt(page, 5)).do).toMatchObject([
    { act: 'look.show', with: { start: 'fromTheBeginning' } },
    { act: 'look.speed' },
  ])
  await page.keyboard.press('Escape')
  await expect(row(page, 5)).toHaveAccessibleName(/show Flutter on Crumb, from the beginning/)
})
test('juice: a suggestion, its strength, its parts, and away with it', async ({ page }) => {
  await open(page, 'project=beach')
  await row(page, 1).click()
  // Where it suits best, it is in sight before anyone points at the line.
  await expect(page.getByRole('button', { name: '+ Effect: Pickup' })).toBeVisible()
  await page.locator('[data-focus^="part:"]').nth(1).focus()
  await page.keyboard.press('j')
  expect((await ruleAt(page, 1)).do[0]?.juice).toEqual({ preset: 'pickup', strength: 3 })
  await expect(undo(page)).toHaveText('Undo: add Pickup effect to rule 1')
  expect(await log(page)).toEqual(['juice {"preset":"pickup","strength":3} on {"ref":"t_crab"}'])
  await page.getByRole('radio', { name: 'Big' }).click()
  await page.getByText('Squash', { exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Squash' })).not.toBeChecked()
  expect((await ruleAt(page, 1)).do[0]?.juice).toEqual({
    preset: 'pickup',
    strength: 4,
    parts: { squash: null },
  })
  await page.getByRole('button', { name: 'Done' }).first().click()
  await expect(button(page, 'Big Pickup effect (adjusted)')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  expect((await ruleAt(page, 1)).do[0]?.juice).toBeUndefined()
  // Adding ten to Score has nobody to land on, so it lands on the first Thing picked.
  await page.locator('[data-focus^="part:"]').nth(2).focus()
  await page.keyboard.press('j')
  expect((await ruleAt(page, 1)).do[1]?.juice).toMatchObject({ preset: 'pickup', on: { ref: 't_bubble' } })
})

test('talking: lines like a script, a question, and the rules for its answers', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'gull tou bubble')
  await type(page, 'gull says')
  await type(page, 'Good morning.')
  await type(page, 'Nice tide.')
  await page.keyboard.press('Enter')
  expect((await ruleAt(page, 4)).do.map(({ act, with: { text } }) => [act, text])).toEqual([
    ['speech.say', 'Good morning.'],
    ['speech.say', 'Nice tide.'],
  ])
  await page.getByRole('button', { name: '+ then', exact: true }).click()
  await type(page, 'gull asks')
  await type(page, 'Pay the toll?')
  await type(page, 'Yes, 5 coins')
  await page.getByRole('button', { name: '+ Choice' }).click()
  await type(page, 'Not today')
  expect((await ruleAt(page, 4)).do[2]).toMatchObject({
    act: 'speech.ask',
    with: { name: 'Question 1', text: 'Pay the toll?', choice1: 'Yes, 5 coins', choice2: 'Not today' },
  })
  await page.getByRole('button', { name: '+ What happens' }).nth(1).click()
  await type(page, 'remove gull')
  await page.keyboard.press('Escape')
  expect((await ruleAt(page, 5)).when[0]).toMatchObject({
    test: 'speech.answered',
    with: { name: 'Question 1', choice: 2 },
  })
  await expect(row(page, 5)).toHaveAccessibleName(/the answer to Question 1 is 2 \(Not today\)/)
  await row(page, 4).click()
  await expect(page.getByRole('button', { name: 'Go to rule 5' })).toBeVisible()
  // Its rules follow a new name, and a choice that moves up.
  await button(page, 'Question 1').click()
  await field(page).fill('Toll')
  await page.keyboard.press('Enter')
  expect((await ruleAt(page, 5)).when[0]).toMatchObject({ with: { name: 'Toll' } })
  await expect(undo(page)).toHaveText('Undo: call the question Toll')
  await page.getByRole('button', { name: 'Delete choice 1' }).click()
  expect((await ruleAt(page, 4)).do[2]?.with).toMatchObject({ choice1: 'Not today' })
  expect((await ruleAt(page, 5)).when[0]).toMatchObject({ with: { choice: 1 } })
  await page.getByRole('button', { name: 'Delete choice 1' }).click()
  await expect(page.getByText('Toll has no choice 1, so this never happens.')).toBeVisible()
})

test('juice is the first thing to add after an action, by typing too', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'crab touches gull')
  await type(page, 'remove gull')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[role="option"]').first()).toHaveText('with Pickup effect')
  // Whoever knows the word of the trade finds it too.
  await field(page).pressSequentially('juice')
  await expect(page.locator('[role="option"]').first()).toHaveText('with Pickup effect')
  await field(page).fill('')
  await field(page).pressSequentially('pick')
  await page.keyboard.press('Enter')
  expect((await ruleAt(page, 4)).do.map(({ act, juice }) => [act, juice?.preset])).toEqual([
    ['copy.remove', 'pickup'],
  ])
  await expect(page.getByRole('radio', { name: 'Big' })).toBeVisible()
})
