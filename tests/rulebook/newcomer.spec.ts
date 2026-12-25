import { expect, type Page, test } from '@playwright/test'
import {
  choose,
  field,
  log,
  open,
  type PageTools,
  project,
  row,
  ruleAt,
  rulesOf,
  type,
  undo,
} from './helpers.ts'

// What somebody meets who has just begun a game.
const options = '[role="option"]'

test('with no Things, the first choice is to add one, and Values come last', async ({ page }) => {
  await open(page, 'project=empty')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await expect(page.locator(options).first()).toHaveText('Add a Thing first')
  await expect(page.locator(options).last()).toHaveText('a new Value…')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  expect(await log(page)).toEqual(['new Thing'])
  // The gap waits, and offers the Thing as soon as there is one.
  await page.evaluate(() => (window as unknown as PageTools).page.addThing('t_crab'))
  await expect(page.locator(options).first()).toHaveText('Crab')
  await expect(page.locator(options).filter({ hasText: 'Add a Thing first' })).toHaveCount(0)
  await page.evaluate(() => (window as unknown as PageTools).page.addThing('t_bubble'))
  await field(page).focus()
  await type(page, 'crab touches bubble')
  await type(page, 'remove bubble')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/Crab touches Bubble, do remove Bubble, once/)
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
})
test('the Do box is the same, and the line stays away where nothing can open New Thing', async ({ page }) => {
  await open(page, 'project=empty')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'the scene starts')
  await expect(page.locator(options).first()).toHaveText('Add a Thing first')
  await expect(page.locator(options).last()).toHaveText('a new Value…')
  await open(page, 'project=empty&alone')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await expect(page.locator(options).last()).toHaveText('a new Value…')
  await expect(page.getByRole('option', { name: 'Add a Thing first' })).toHaveCount(0)
})

test('a rule about a deleted Thing says which, also when the Rulebook was hidden, and undo mends it', async ({
  page,
}) => {
  await open(page, 'project=beach')
  const tools = (run: 'hide' | 'show' | 'drop') =>
    page.evaluate((what) => {
      const { hide, dropThing } = (window as unknown as PageTools).page
      if (what === 'drop') dropThing('t_crab')
      else hide(what === 'hide')
    }, run)
  await tools('hide')
  await tools('drop')
  await tools('show')
  await expect(row(page, 1)).toHaveAccessibleName(
    /Bubble touches Crab, .*Unfinished: skipped in Play\. Crab is missing\.$/,
  )
  await expect(page.locator('.rb-unfinished').first()).toHaveText(
    'Unfinished: skipped in Play. Crab is missing.',
  )
  await expect(page.locator('.rb-phrase.missing').first()).toHaveText('Crab')
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(page.locator('.rb-unfinished')).toHaveCount(0)
  await expect(page.locator('.rb-phrase.missing')).toHaveCount(0)
})

test('after an action the rule stays open for another, with Done in sight; Enter or Esc closes it', async ({
  page,
}) => {
  await open(page, 'project=beach')
  const done = page.locator('.rb-foot').getByRole('button', { name: 'Done' })
  const write = async () => {
    await page.getByRole('button', { name: '+ Rule' }).click()
    await type(page, 'crab touches gull')
    await type(page, 'remove gull')
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveAccessibleName('what else happens?')
    await expect(field(page)).toHaveAccessibleDescription(/Enter or Esc: done/)
    await expect(page.locator(options)).toHaveCount(0)
    await expect(done).toBeInViewport({ ratio: 1 })
  }
  await write()
  // A second action, by just typing on.
  await type(page, 'add 10 score')
  await expect(done).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Enter')
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
  await expect(row(page, 4)).toBeFocused()
  expect((await ruleAt(page, 4)).do.map(({ act }) => act)).toEqual(['copy.remove', 'value.add'])
  await write()
  await page.keyboard.press('Escape')
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
  expect((await ruleAt(page, 5)).do).toHaveLength(1)
  // The list opens by a click or an arrow.
  await write()
  await field(page).click()
  await expect(page.locator(options).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await write()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator(options).first()).toHaveAttribute('aria-selected', 'true')
})

test('keeping score: the Value a phrase needs is made with it, in one undo step', async ({ page }) => {
  await open(page, 'project=empty')
  await page.evaluate(() => (window as unknown as PageTools).page.addThing('t_crab'))
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'the scene starts')
  await field(page).pressSequentially('add 1 to score')
  const first = page.locator(options).first()
  await expect(first).toHaveText('add 1 to Score and make a Value called Score')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/do add 1 to Score/)
  const values = async () => (await project(page)).values.map(({ name, type, start }) => [name, type, start])
  expect(await values()).toEqual([['Score', 'number', 0]])
  await undo(page).click()
  expect(await values()).toEqual([])
  await expect(row(page, 1)).toHaveCount(0)
})
test('in an open gap too: a Value, a sum with a new name, and a Thing', async ({ page }) => {
  await open(page, 'project=empty')
  const add = (id: string) =>
    page.evaluate((thing) => (window as unknown as PageTools).page.addThing(thing), id)
  await add('t_crab')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'the scene starts')
  await field(page).pressSequentially('add')
  await choose(page, 'add 10 to …')
  await type(page, 'Score')
  await expect(field(page)).toHaveValue('10')
  await field(page).fill('10 + high score')
  await page.getByRole('button', { name: 'Make a Value called High score' }).click()
  await expect(field(page)).toHaveValue('10 + High score')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/do add 10 \+ High score to Score/)
  expect((await project(page)).values.map(({ name }) => name)).toEqual(['Score', 'High score'])
  // The sum and the Value it needed are one undo step.
  await row(page, 1).click()
  await page.locator('.rb-rule.open').getByRole('button', { name: '10 + High score', exact: true }).click()
  await field(page).fill('1 + best')
  await page.getByRole('button', { name: 'Make a Value called Best' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' * 2')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/do add 1 \+ Best \* 2 to Score/)
  await undo(page).click()
  await expect(row(page, 1)).toHaveAccessibleName(/do add 10 \+ High score to Score/)
  expect((await project(page)).values.map(({ name }) => name)).toEqual(['Score', 'High score'])
  // A Thing made for a gap goes into it.
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('crab touches')
  await choose(page, 'Crab touches …')
  await type(page, 'bubble')
  expect(await log(page)).toEqual(['new Thing'])
  await add('t_bubble')
  await expect(page.locator('.rb-rule.open')).toContainText(/Crab\s*touches\s*Bubble/)
})
test('a number that is written once can be kept up to date', async ({ page }) => {
  await open(page, 'project=sign')
  const said = page.locator('.rb-stale')
  await expect(said).toContainText('This is written only once, so Sign will not change when Score does.')
  // Beside the line in the open rule too.
  await row(page, 1).click()
  await expect(page.locator('.rb-rule.open .rb-stale')).toHaveCount(1)
  await said.getByRole('button', { name: 'Keep it up to date' }).focus()
  await page.keyboard.press('Enter')
  await expect(said).toHaveCount(0)
  await expect(row(page, 1)).toHaveAccessibleName(/^Rule 1\. When the scene starts, do set Score to 0/)
  await expect(row(page, 2)).toHaveAccessibleName('Rule 2. When always, do make Sign read “Score Score”.')
  await expect(row(page, 2)).toBeFocused()
  await undo(page).click()
  await expect(said).toHaveCount(1)
})
test('a rule that comes too late says so, and can be put right', async ({ page }) => {
  await open(page, 'project=late')
  const said = page.locator('.rb-taken')
  const before = said.getByRole('button', { name: 'Put it before Rule 1' })
  await expect(said).toHaveCount(1)
  await expect(said).toContainText('Rule 1 removes the Crab first, so this never happens.')
  await expect(row(page, 2)).toHaveAccessibleName(/Rule 1 removes the Crab first, so this never happens\.$/)
  await before.focus()
  await page.keyboard.press('Enter')
  await expect(row(page, 1)).toHaveAccessibleName(/do end the game: lost/)
  await expect(row(page, 1)).toBeFocused()
  await expect(said).toHaveCount(0)
  await undo(page).click()
  await expect(said).toHaveCount(1)
  // Beside the open rule too, and both can be one.
  await row(page, 2).click()
  await expect(page.locator('.rb-rule.open .rb-taken')).toHaveCount(1)
  await said.getByRole('button', { name: 'Add this to Rule 1' }).click()
  await expect(row(page, 1)).toHaveAccessibleName(/do end the game: lost.* remove .*Crab/)
  await expect(row(page, 1)).toBeFocused()
  await expect(row(page, 2)).toHaveCount(0)
  await undo(page).click()
  await expect(row(page, 2)).toHaveAccessibleName(/do end the game: lost/)
})
test('where nothing fits, the nearest are offered and never taken unasked', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('crab florbs the gull')
  const near = page.getByRole('group', { name: 'Did you mean one of these?' })
  await expect(near.getByRole('option').first()).toHaveText('Crab touches Gull')
  await expect(page.locator('.rb-none')).toHaveText('The Rulebook does not know “florbs”.')
  await expect(
    page.getByRole('status').filter({ hasText: 'Did you mean one of these? Crab touches Gull' }),
  ).toHaveCount(1)
  await expect(page.getByRole('option', { selected: true })).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('crab florbs the gull')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { selected: true })).toHaveText('Crab touches Gull')
  await page.keyboard.press('Enter')
  expect((await ruleAt(page, 4)).when).toMatchObject([
    { test: 'copy.touches', with: { a: { ref: 't_crab' }, b: { ref: 't_gull' } } },
  ])
  // What is found is still taken by Enter alone.
  await type(page, 'remove gull')
  expect((await ruleAt(page, 4)).do).toMatchObject([{ act: 'copy.remove' }])
})
test('a whole rule in one sentence fills When and Do, and is one undo step', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('when the crab touches the gull the crab gets bigger and add 1 to tide')
  await expect(page.getByRole('option').first()).toHaveText(
    /When\s*Crab touches Gull, do\s*change\s*those Crabs' size by 10\s*then\s*add 1 to Tide/,
  )
  await page.keyboard.press('Enter')
  const written = await ruleAt(page, 4)
  expect(written.when).toMatchObject([
    { test: 'copy.touches', with: { a: { ref: 't_crab' }, b: { ref: 't_gull' } } },
  ])
  expect(written.do).toMatchObject([
    { act: 'copy.changeProperty', with: { who: { ref: 't_crab' }, by: 10 } },
    { act: 'value.add', with: { value: { value: 'v_tide' }, amount: 1 } },
  ])
  await page.keyboard.press('Escape')
  await undo(page).click()
  await expect(row(page, 4)).toHaveCount(0)
})
test('hidden only while it touches: the way back is written too, in one undo step', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'crab touches gull')
  await field(page).pressSequentially('hide the gull')
  const lasting = page.getByRole('option').filter({ hasText: 'while' })
  await expect(lasting).toContainText(/otherwise\s*show\s*Gull/)
  await lasting.click()
  await page.keyboard.press('Escape')
  expect((await ruleAt(page, 4)).when).toMatchObject([{ test: 'copy.isTouching' }])
  await expect(row(page, 5)).toHaveAttribute('aria-label', /otherwise.* show Gull/)
  await undo(page).click()
  await expect(row(page, 5)).toHaveCount(0)
  await expect(row(page, 4)).toHaveCount(0)
})
test('a trait said in the When box changes the Thing, needs no rule, and is one undo step', async ({
  page,
}) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('the gull chases the bubble')
  const always = page.getByRole('option').first()
  await expect(always).toContainText('Always: Gull: Chaser, towards Bubble')
  await expect(always).toContainText('this changes Gull, and needs no rule')
  await page.keyboard.press('Enter')
  await expect(row(page, 4)).toHaveCount(0)
  const gull = async () => (await project(page)).things.find(({ name }) => name === 'Gull')
  expect((await gull())?.traits).toContainEqual({
    type: 'chaser',
    on: true,
    settings: { target: 't_bubble', range: 0 },
  })
  await expect(page.locator('.rb-made')).toContainText('Gull: Chaser, towards Bubble')
  await undo(page).click()
  expect((await gull())?.traits).not.toContainEqual(expect.objectContaining({ type: 'chaser', on: true }))
  await expect(page.locator('.rb-made')).toHaveCount(0)
})
test('one Thing does something to another: the rule is written, with or without the Thing', async ({
  page,
}) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('the gull makes the crab bigger')
  await expect(page.getByRole('option')).toHaveCount(2)
  await page.getByRole('option').filter({ hasNotText: 'remove' }).click()
  await page.keyboard.press('Escape')
  const written = await ruleAt(page, 4)
  expect(written.when).toMatchObject([{ test: 'copy.touches' }])
  expect(written.do).toMatchObject([{ act: 'copy.changeProperty' }])
  await undo(page).click()
  await expect(row(page, 4)).toHaveCount(0)
})
test('only how it ends: Do is filled, and it asks when', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'the player wins')
  const written = await ruleAt(page, 4)
  expect(written.do).toMatchObject([{ act: 'game.end', with: { result: 'won' } }])
  await expect(field(page)).toBeFocused()
  await type(page, 'crab touches gull')
  expect((await ruleAt(page, 4)).when).toMatchObject([{ test: 'copy.touches' }])
})
test('the hint speaks of what was typed', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('shield florbs')
  await expect(page.locator('.rb-box')).toContainText('Shield')
})
test('a word that nobody knows is named, and what cannot be done yet is said', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  const said = page.locator('.rb-none')
  await field(page).pressSequentially('crab zorbles the gull')
  await expect(said).toHaveText('The Rulebook does not know “zorbles”.')
  await expect(page.getByRole('option').first()).toHaveText('Crab touches Gull')
  await field(page).fill('')
  await field(page).pressSequentially('crab touches gull twice')
  await expect(said).toContainText(
    'Knockabout cannot do that yet: a rule cannot count how often something happened.',
  )
  await expect(page.getByRole('group', { name: 'Did you mean one of these?' })).toBeVisible()
})
test('a timer that nobody can see gets words on the screen, once and in one step', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'the scene starts')
  await type(page, 'start the timer Clock for 20 seconds')
  const offer = page.getByRole('button', { name: 'Show the time on the screen' })
  await page.keyboard.press('Escape')
  await row(page, 4).click()
  const words = async () => (await project(page)).things.filter(({ name }) => name === 'Clock counter')
  await offer.click()
  await expect(offer).toHaveCount(0)
  expect(await words()).toMatchObject([
    { kind: 'text', text: { content: { f: '"Time " & ceil(timeLeft("Clock"))' } } },
  ])
  const [scene] = (await project(page)).scenes
  const copy = scene?.copies.find(({ thing }) => thing.length > 0 && scene.copies.at(-1)?.thing === thing)
  expect(scene?.layers.find(({ id }) => id === copy?.layer)?.fixed).toBe(true)
  await undo(page).click()
  expect(await words()).toEqual([])
  await row(page, 4).click()
  await page.getByRole('button', { name: 'No, thanks' }).click()
  await expect(offer).toHaveCount(0)
})
test('walking is left to a trait, and one that has it says so', async ({ page }) => {
  await open(page, 'project=beach')
  const add = async () => {
    await page.getByRole('button', { name: '+ Rule' }).click()
    await type(page, 'the scene starts')
  }
  await add()
  await type(page, 'crab walks right')
  await page.keyboard.press('Escape')
  await expect(row(page, 4)).toHaveAccessibleName(/do switch every Crab to Top-down Mover/)
  const traits = async () => (await project(page)).things.find(({ name }) => name === 'Crab')?.traits
  const roles = async () => (await project(page)).controls.map(({ role }) => role)
  expect(await traits()).toMatchObject([{ type: 'topDownMover' }])
  expect(await roles()).toEqual(expect.arrayContaining(['left', 'right', 'up', 'down']))
  await add()
  await field(page).pressSequentially('crab walks left')
  await expect(page.getByRole('option').first()).toHaveText(
    /Crab moves with the arrow keys already\s*Top-down Mover: see its settings/,
  )
  await page.keyboard.press('Enter')
  expect(await log(page)).toEqual(['topDownMover of t_crab'])
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
  // The rule had nothing to do any more, so it is gone, and Undo brings it back.
  const rules = async () => (await project(page)).scenes[0]?.rules.items.length
  const left = await rules()
  await expect(page.locator('output')).toContainText('Undo brings it back')
  await expect(undo(page)).toHaveText('Undo: put away the begun rule')
  await undo(page).click()
  await expect.poll(rules).toBe((left ?? 0) + 1)
})
test('slips of the finger find what was meant', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'crba tuches bublle')
  await expect(page.locator('.rb-rule.open')).toContainText(/Crab\s*touches\s*Bubble/)
  await field(page).pressSequentially('remov')
  await choose(page, 'remove …')
  // A name in a gap: the one that was meant, and still a new one.
  await field(page).pressSequentially('buble')
  await expect(page.getByRole('option').first()).toContainText('Bubble')
  await expect(page.getByRole('option').last()).toContainText('Thing')
  await page.keyboard.press('Enter')
  await expect(page.locator('.rb-rule.open')).toContainText(/remove\s*(?:those |that )?Bubble/)
})
test('what no rule can do is said, and a name that is not there leads to New Thing', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await field(page).pressSequentially('crab touches spaceship')
  await expect(page.locator('.rb-none')).toHaveText('The Rulebook does not know “spaceship”.')
  await page.getByRole('button', { name: 'Add a Thing', exact: true }).click()
  expect(await log(page)).toEqual(['new Thing'])
  await field(page).fill('')
  await type(page, 'the scene starts')
  await field(page).pressSequentially('pause the game')
  await expect(page.locator('.rb-none')).toContainText('A rule cannot pause the game.')
})

/** Crab touches Bubble, ready for what happens then. */
async function touching(page: Page) {
  await open(page, 'project=empty')
  await page.evaluate(() => {
    for (const id of ['t_crab', 't_bubble', 't_gull']) (window as unknown as PageTools).page.addThing(id)
  })
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'crab touches bubble')
}
const lives = async (page: Page) => (await project(page)).values.map(({ name, start }) => [name, start])

test('lives: how many at the start is asked where the rule is written, and it is all one undo step', async ({
  page,
}) => {
  await touching(page)
  await field(page).pressSequentially('lose a life')
  await expect(page.locator(options).first()).toHaveText('take 1 from Lives and make a Value called Lives')
  await page.keyboard.press('Enter')
  const start = page.getByLabel('How many lives at the start?')
  await expect(start).toBeFocused()
  await expect(start).toHaveValue('3')
  // Nothing is made before the answer, and Esc goes back to what was typed.
  expect(await lives(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('lose a life')
  await page.keyboard.press('Enter')
  await page.keyboard.type('many')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Type a number, such as 3.')).toBeVisible()
  await start.fill('5')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/Crab touches Bubble, do take 1 from Lives/)
  expect(await lives(page)).toEqual([['Lives', 5]])
  // The number is found by clicking the Value.
  await row(page, 1).click()
  await page.locator('.rb-rule.open').getByRole('button', { name: 'Lives', exact: true }).click()
  const starts = page.getByLabel('Lives starts at')
  await expect(starts).toHaveValue('5')
  await starts.fill('4')
  await page.keyboard.press('Enter')
  expect(await lives(page)).toEqual([['Lives', 4]])
  await page.keyboard.press('Escape')
  await undo(page).click()
  expect(await lives(page)).toEqual([['Lives', 5]])
  await undo(page).click()
  expect(await lives(page)).toEqual([])
  await expect(row(page, 1)).toHaveCount(0)
})
test('a rule that is true too soon says why, and one press mends it', async ({ page }) => {
  await touching(page)
  await type(page, 'add 1 to lives')
  await page.getByLabel('How many lives at the start?').fill('0')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'lives are 0')
  await type(page, 'game over')
  await page.keyboard.press('Escape')
  const warning = page.locator('.rb-warning').filter({ hasText: 'starts at' })
  await expect(warning).toHaveCount(0)
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'the game starts')
  await type(page, 'set lives to 3')
  await page.keyboard.press('Escape')
  await expect(row(page, 2)).toHaveAccessibleName(/Lives is 0, do end the game: lost, saying “Game over”/)
  await expect(warning).toContainText(
    'Lives starts at 0, so this is true as soon as the game starts. Rule 3 sets it to 3, but rules run from top to bottom, so that comes too late.',
  )
  await row(page, 2).click()
  await page.getByRole('button', { name: 'Let Lives start at 3' }).click()
  await expect(warning).toHaveCount(0)
  expect(await lives(page)).toEqual([['Lives', 3]])
})
test('what a choice brings along is there after it, and gone after one undo', async ({ page }) => {
  await touching(page)
  await type(page, 'gull chases crab')
  await page.keyboard.press('Escape')
  const doc = () => project(page)
  const gull = async () => (await doc()).things.find(({ name }) => name === 'Gull')?.traits
  expect(await gull()).toContainEqual({ type: 'chaser', on: false, settings: { target: 't_crab' } })
  expect((await ruleAt(page, 1)).do).toMatchObject([
    { act: 'trait.on', with: { trait: 'chaser', who: { ref: 't_gull' } } },
  ])
  await undo(page).click()
  expect((await gull())?.some(({ type: kind }) => kind === 'chaser')).toBe(false)
  await expect(row(page, 1)).toHaveCount(0)

  await touching(page)
  await type(page, 'show a message saying Well done')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/do make Message read “Well done”/)
  const message = (await doc()).things.find(({ name }) => name === 'Message')
  expect(message).toMatchObject({ kind: 'text', text: { content: '' } })
  expect((await doc()).scenes[0]?.copies.filter(({ thing }) => thing === message?.id)).toHaveLength(1)
  await undo(page).click()
  expect((await doc()).things.map(({ name }) => name)).not.toContain('Message')

  await touching(page)
  await type(page, 'shoot a bubble')
  await page.keyboard.press('Escape')
  expect((await ruleAt(page, 1)).do.map(({ act }) => act)).toEqual(['copy.create', 'copy.launch'])
})
test('wait: the rest goes in a rule below, and the writing goes on there', async ({ page }) => {
  await touching(page)
  await type(page, 'wait 2 seconds')
  await expect(field(page)).toBeFocused()
  await type(page, 'remove gull')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/do start the timer Wait for 2 seconds/)
  await expect(row(page, 2)).toHaveAccessibleName(/the timer Wait finishes, do remove/)
})
test('talk in a rule that stays true starts only when it begins', async ({ page }) => {
  await touching(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'crab is near gull')
  await field(page).pressSequentially('crab says hello')
  await expect(page.locator(options).first()).toContainText('once, when it becomes true')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  expect((await rulesOf(page)).at(-1)).toMatchObject({ pace: { kind: 'once' }, do: [{ act: 'speech.say' }] })
})
test('in a finished rule too, what a choice brings along is one undo step', async ({ page }) => {
  await touching(page)
  await type(page, 'remove bubble')
  await page.keyboard.press('Escape')
  const before = await project(page)
  for (const typed of ['gull chases crab', 'show a message saying Hi', 'shoot a bubble', 'lose a life']) {
    await row(page, 1).click()
    await page.locator('.rb-rule.open').getByRole('button', { name: '+ then' }).click()
    await type(page, typed)
    if (typed === 'lose a life') await page.keyboard.press('Enter')
    await expect.poll(async () => (await ruleAt(page, 1)).do.length, typed).toBeGreaterThan(1)
    await page.keyboard.press('Escape')
    await undo(page).click()
    expect(await project(page), typed).toEqual(before)
    await page.keyboard.press('Escape')
  }
})

test('a Thing gets a number of its own by typing it, and is told where it lives', async ({ page }) => {
  await touching(page)
  await field(page).pressSequentially('crab loses 1 fuel')
  await expect(page.locator(options).first()).toHaveText(
    /^take 1 from (every |the |that |those )?Crabs?'s? Fuel and give Crab its own Value Fuel$/,
  )
  await page.keyboard.press('Enter')
  const start = page.getByLabel('How much fuel at the start?')
  await expect(start).toBeFocused()
  await expect(
    page.getByText(
      'Every Crab gets its own Fuel. To find it later, click Crab: it is in Details, under Values.',
    ),
  ).toBeVisible()
  await start.fill('20')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  const fuel = async () =>
    (await project(page)).things
      .filter(({ id }) => id === 't_crab')
      .flatMap(({ values }) => values)
      .map((v) => [v.name, v.start])
      .filter(([name]) => name === 'Fuel')
  expect(await fuel()).toEqual([['Fuel', 20]])
  expect((await project(page)).values.filter(({ name }) => /fuel/i.test(name))).toEqual([])
  // From now on it is there: nothing is offered to be made.
  await row(page, 1).click()
  await page.locator('.rb-rule.open').getByRole('button', { name: '+ then' }).click()
  await field(page).pressSequentially('set crab size to fuel')
  await expect(page.locator(options).first()).toHaveText(/^set .*Crab.* size to .*Crab.* Fuel$/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await undo(page).click()
  expect(await fuel()).toEqual([])
})
test('in the gap of a Value too: "crab fuel" is the Crab\'s own', async ({ page }) => {
  await touching(page)
  await type(page, 'add 1 to score')
  await page.keyboard.press('Escape')
  await row(page, 1).click()
  await page.locator('.rb-rule.open').getByRole('button', { name: 'Score', exact: true }).click()
  await field(page).pressSequentially('crab fuel')
  await expect(page.locator(options)).toHaveText(['Give Crab its own Value Fuel'])
})

test('a rule without its sound is not unfinished: the line says that it is silent', async ({ page }) => {
  await touching(page)
  await type(page, 'add 1 to score')
  await type(page, 'play a sound')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toHaveAccessibleName(/play sound .*No sound chosen yet/)
  await expect(row(page, 1)).not.toHaveAccessibleName(/Unfinished/)
  await expect(page.locator('.rulebook, body').first()).not.toContainText('skipped in Play')
  await expect(page.getByText('No sound chosen yet', { exact: true })).toBeVisible()
})
test('somewhere in the scene is one readable row, and the view is one choice away', async ({ page }) => {
  await open(page, 'project=beach')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'bubble touches crab')
  await type(page, 'create bubble')
  await page.locator('.rb-rule.open').getByRole('button', { name: 'the scene', exact: true }).click()
  await choose(page, 'the view')
  await page.keyboard.press('Escape')
  await expect(row(page, 4)).toHaveAccessibleName(/do create Bubble somewhere in the view/)
  expect((await ruleAt(page, 4)).do).toMatchObject([
    { act: 'copy.createSomewhere', with: { thing: 't_bubble', where: 'theView' } },
  ])
})
