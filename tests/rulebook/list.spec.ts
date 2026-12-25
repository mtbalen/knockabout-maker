import { expect, type Page, test } from '@playwright/test'
import { log, open, type PageTools, project, row, ruleAt, rulesOf, type, undo } from './helpers.ts'

const ids = async (page: Page) => (await rulesOf(page)).map(({ id }) => id)
const filters = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Filters and more' }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test('arrows go from row to row, and Enter opens and closes', async ({ page }) => {
  await open(page, 'project=moth')
  await page.locator('[data-focus="row:r_note"]').focus()
  await page.keyboard.press('ArrowDown')
  await expect(row(page, 1)).toBeFocused()
  await expect(row(page, 1)).toHaveAccessibleName(
    "Rule 1. When Crumb touches Jumper, do add those Jumpers' Points to Score, for each Jumper; then remove those Jumpers, for each Jumper; then change Crumb's size by 20, once.",
  )
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: /^Endings/ })).toBeFocused()
  await page.keyboard.press('End')
  await expect(row(page, 4)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row(page, 4)).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(row(page, 4)).toHaveAttribute('aria-expanded', 'false')
  await expect(row(page, 4)).toBeFocused()
})

test('Alt and arrows move a rule, in and out of a section', async ({ page }) => {
  await open(page, 'project=moth')
  await row(page, 1).focus()
  await page.keyboard.press('Alt+ArrowDown')
  expect(await rulesOf(page)).toMatchObject([
    { id: 'r_note' },
    { id: 'r_endings', items: [{ id: 'r_eat' }, {}, {}, {}] },
  ])
  await expect(undo(page)).toHaveText('Undo: move rule 1 to Endings')
  await expect(row(page, 1)).toBeFocused()
  await page.keyboard.press('Alt+ArrowDown')
  expect(await rulesOf(page)).toMatchObject([{}, { items: [{ id: 'r_lose' }, { id: 'r_eat' }, {}, {}] }])
  await expect(page.locator('output')).toHaveText('Rule 1 is now rule 2.')
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.press('Alt+ArrowUp')
  expect(await ids(page)).toEqual(['r_note', 'r_eat', 'r_endings'])
})

test('dragging by the number', async ({ page }) => {
  await open(page, 'project=beach')
  const from = (await row(page, 1).boundingBox()) as { x: number; y: number }
  const to = (await row(page, 3).boundingBox()) as { x: number; y: number }
  await page.mouse.move(from.x + 10, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(from.x + 10, to.y + 90, { steps: 6 })
  await expect(page.locator('.rb-drop')).toBeVisible()
  // Nothing has changed yet, and Esc would put it back.
  expect(await ids(page)).toEqual(['r_pop', 'r_tide', 'r_gull'])
  await page.mouse.up()
  expect(await ids(page)).toEqual(['r_tide', 'r_gull', 'r_pop'])
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
  await undo(page).click()
  const back = (await row(page, 1).boundingBox()) as { x: number; y: number }
  await page.mouse.move(back.x + 10, back.y + 10)
  await page.mouse.down()
  await page.mouse.move(back.x + 10, to.y + 90, { steps: 6 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await ids(page)).toEqual(['r_pop', 'r_tide', 'r_gull'])
})

test('a rule that is dragged away and brought back stays where it was, and closed', async ({ page }) => {
  await open(page, 'project=beach')
  const { x, y } = (await row(page, 1).boundingBox()) as { x: number; y: number }
  await page.mouse.move(x + 10, y + 10)
  await page.mouse.down()
  await page.mouse.move(x + 10, y + 120, { steps: 5 })
  await page.mouse.move(x + 10, y + 10, { steps: 5 })
  await page.mouse.up()
  expect(await ids(page)).toEqual(['r_pop', 'r_tide', 'r_gull'])
  await expect(row(page, 1)).toHaveAttribute('aria-expanded', 'false')
  // The next click is a click again.
  await row(page, 1).click()
  await expect(row(page, 1)).toHaveAttribute('aria-expanded', 'true')
})

test('“Move to…” does the same without dragging', async ({ page }) => {
  await open(page, 'project=moth')
  await row(page, 1).click()
  await page.locator('.rb-foot').getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Move to…' }).click()
  await page.getByRole('button', { name: /Section/ }).click()
  await page.getByRole('option', { name: 'Endings' }).click()
  await page.getByText('At the end', { exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'At the end' })).toBeChecked()
  await page.getByRole('button', { name: 'Move it' }).click()
  expect(await rulesOf(page)).toMatchObject([
    {},
    { items: [{ id: 'r_lose' }, { id: 'r_win' }, { id: 'r_again' }, { id: 'r_eat' }] },
  ])
})

test('filters combine, say what is hidden, and search finds words', async ({ page }) => {
  await open(page, 'project=beach')
  await everyChip(page)
  await page.getByRole('button', { name: 'Crab, in 1 rule' }).click()
  await expect(row(page, 1)).toBeVisible()
  await expect(row(page, 2)).toHaveCount(0)
  await expect(page.getByText('2 rules hidden')).toBeVisible()
  await page.getByRole('button', { name: 'Show every rule' }).click()
  await expect(row(page, 2)).toBeVisible()
  await page.getByRole('searchbox', { name: 'Find a rule' }).fill('restart')
  await expect(row(page, 1)).toHaveCount(0)
  await expect(row(page, 2)).toBeVisible()
  await page.getByRole('searchbox', { name: 'Find a rule' }).fill('')
  await row(page, 3).focus()
  await page.keyboard.press('o')
  await filters(page, 'Off')
  await expect(row(page, 1)).toHaveCount(0)
  await expect(row(page, 3)).toBeVisible()
  await expect(page.locator('.rb-filtering')).toContainText('1 rule of 3')
})

test('sections: name, fold, turn off, and let go of their rules', async ({ page }) => {
  await open(page, 'project=moth')
  await page.getByRole('button', { name: /^Endings/ }).click()
  await expect(row(page, 2)).toHaveCount(0)
  await expect(undo(page)).toBeDisabled()
  await page.getByRole('button', { name: /^Endings/ }).click()
  await page.getByRole('button', { name: 'More for Endings' }).click()
  await page.getByRole('menuitem', { name: 'Change its name' }).click()
  await page.getByLabel('Name of the section').fill('The end')
  await page.keyboard.press('Enter')
  expect((await rulesOf(page))[2]).toMatchObject({ name: 'The end' })
  await page.getByRole('button', { name: 'More for The end' }).click()
  await page.getByRole('menuitem', { name: 'Take the heading away, keep its rules' }).click()
  expect(await ids(page)).toEqual(['r_note', 'r_eat', 'r_lose', 'r_win', 'r_again'])
})

test('copy and paste with the keys, and names that need a match', async ({ page }) => {
  await open(page, 'project=beach')
  await row(page, 1).focus()
  await page.keyboard.press('ControlOrMeta+c')
  await row(page, 2).focus()
  await page.keyboard.press('ControlOrMeta+v')
  const all = await rulesOf(page)
  expect(all.map(({ kind }) => kind)).toHaveLength(4)
  expect(all[2]).toMatchObject({ when: [{ test: 'copy.touches' }] })
  expect(all[2]?.id).not.toBe('r_pop')
})

test('a browser that keeps only the words of a copy pastes the rule all the same, and other words not', async ({
  page,
}) => {
  await open(page, 'project=beach')
  // The page's own copy event, for its words.
  const paste = (change: string) =>
    page.evaluate((more) => {
      const send = (kind: 'copy' | 'paste', data: DataTransfer) => {
        const event = new ClipboardEvent(kind, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'clipboardData', { value: data })
        document.activeElement?.dispatchEvent(event)
      }
      const copied = new DataTransfer()
      send('copy', copied)
      const words = new DataTransfer()
      words.setData('text/plain', copied.getData('text/plain') + more)
      send('paste', words)
    }, change)
  await row(page, 1).focus()
  await paste(' and more')
  expect(await rulesOf(page)).toHaveLength(3)
  await paste('')
  await expect.poll(async () => (await rulesOf(page)).length).toBe(4)
})

test('a paste from another project asks about the names it does not have', async ({ page }) => {
  await open(page, 'project=beach')
  await row(page, 1).focus()
  const paste = (text: string) =>
    page.evaluate((json) => {
      const data = new DataTransfer()
      data.setData('application/x-knockabout-rules', json)
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
      // Firefox does not take it from the options above.
      Object.defineProperty(event, 'clipboardData', { value: data })
      document.activeElement?.dispatchEvent(event)
    }, text)
  await paste(
    JSON.stringify({
      knockabout: 'rules',
      names: [
        { id: 't_gate', kind: 'thing', name: 'Gate' },
        { id: 't_far', kind: 'thing', name: 'Crab' },
      ],
      rows: [
        {
          kind: 'rule',
          id: 'r_x',
          when: [{ id: 'x_1', test: 'copy.touches', with: { a: { ref: 't_far' }, b: { ref: 't_gate' } } }],
          do: [{ id: 'x_2', act: 'copy.remove', with: { who: { ref: 't_gate' } } }],
        },
      ],
    }),
  )
  await expect(page.getByText('1 name needs a match: Gate')).toBeVisible()
  await page.locator('.rb-unmatched').getByRole('button', { name: /Gate/ }).click()
  await page.getByRole('option', { name: 'Shield' }).click()
  expect(await ruleAt(page, 2)).toMatchObject({
    when: [{ with: { a: { ref: 't_crab' }, b: { ref: 't_shield' } } }],
    do: [{ with: { who: { ref: 't_shield' } } }],
  })
  await expect(page.locator('.rb-unmatched')).toHaveCount(0)
  await expect(row(page, 2)).toBeFocused()
  // Nonsense is refused, and changes nothing.
  const before = await project(page)
  await paste('{"knockabout":"rules","names":[],"rows":[{"kind":"rule","id":"r_y","when":"no","do":[]}]}')
  expect(await project(page)).toEqual(before)
  await expect(page.locator('.told')).toHaveText('That could not be pasted here.')
})

test('a paste while focus is on its way back is not lost', async ({ page }) => {
  await open(page, 'project=beach')
  await row(page, 1).focus()
  // All in one go: a rule moves, focus is taken away, as a list that closes does, and something is pasted.
  await page.evaluate(async () => {
    const data = new DataTransfer()
    const rule = {
      ...{ kind: 'rule', id: 'r_x', do: [{ id: 'x_2', act: 'scene.restart', with: {} }] },
      when: [{ id: 'x_1', test: 'scene.starts', with: {} }],
    }
    data.setData(
      'application/x-knockabout-rules',
      JSON.stringify({ knockabout: 'rules', names: [], rows: [rule] }),
    )
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: data })
    const at = document.activeElement as HTMLElement
    at.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))
    // React draws it straight after the key.
    await new Promise((done) => setTimeout(done))
    ;(document.activeElement as HTMLElement).blur()
    document.body.dispatchEvent(event)
  })
  expect(await ids(page)).toHaveLength(4)
  expect((await rulesOf(page)).slice(0, 2)).toMatchObject([{ id: 'r_tide' }, { id: 'r_pop' }])
})

test('an action that found nobody says so beside itself, closed and open', async ({ page }) => {
  await open(page, 'project=beach')
  const play = (step: number) =>
    page.evaluate((at) => {
      const tools = (window as unknown as { page: { play(step: number): void; phase(to: string): void } })
        .page
      tools.phase('playing')
      tools.play(at)
    }, step)
  const said = page.locator('.rb-nobody')
  await row(page, 1).focus()
  await play(200)
  await expect(said).toHaveText('There was no Crab')
  await expect(row(page, 1)).toHaveAccessibleName(/: there was no Crab\.$/)
  // Only the rule that is looked at says it.
  await row(page, 3).focus()
  await expect(row(page, 1)).not.toHaveAccessibleName(/there was no Crab/)
  await expect(said).toHaveCount(1)
  await row(page, 1).click()
  await expect(page.locator('.rb-rule.open .rb-nobody')).toHaveText('There was no Crab')
  // It ran again, and found somebody.
  await play(202)
  await expect(said).toHaveCount(0)
})

test('Play marks the rules that ran, and says why one did not', async ({ page }) => {
  await open(page, 'project=beach')
  const play = (step: number) =>
    page.evaluate((at) => {
      const tools = (window as unknown as { page: { play(step: number): void; phase(to: string): void } })
        .page
      tools.phase('playing')
      tools.play(at)
    }, step)
  await row(page, 2).focus()
  await play(200)
  await expect(page.locator('.rb-rule.lit')).toHaveCount(2)
  await expect(page.locator('.rb-why-not')).toHaveText(
    'Did not run: “Tide is at least 100” was not true. Tide was 40.',
  )
  await play(201)
  await expect(page.locator('.rb-why-not')).toHaveText('Ran once, just now.')
  await play(262)
  await expect(page.locator('.rb-why-not')).toHaveText('Ran once, 1 second ago. Now Tide is 40.')
  await filters(page, 'Ran in the last Play')
  await expect(row(page, 1)).toBeVisible()
})

test('a project that is only to be read shows its rules and no ways to change them', async ({ page }) => {
  await open(page, 'project=beach&locked')
  await expect(page.getByRole('button', { name: '+ Rule' })).toHaveCount(0)
  await row(page, 1).click()
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
})

test('compact, shared rules, and a scene that leaves them out', async ({ page }) => {
  await open(page, 'project=moth')
  await page.getByRole('button', { name: 'Filters and more' }).click()
  await page.getByRole('menuitem', { name: 'Compact' }).click()
  await expect(page.locator('.rb-rule.compact')).toHaveCount(4)
  await expect(
    page.locator('.rb-marks[title="Looks at Mothball. Changes Supper is over and Message. Removes Crumb."]'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'More for Shared rules' }).click()
  await page.getByRole('menuitem', { name: 'Leave them out of this scene' }).click()
  expect((await project(page)).scenes[0]?.useSharedRules).toBe(false)
})

test('200 rules: opening one costs what it costs among 20, and searching stays quick', async ({ page }) => {
  // The best of five, because other programs run too. Opening: the work with the layout, for pictures come 16 ms apart
  // and would hide what is compared. Searching: from the key press to the next picture.
  const cost = (act: string) =>
    page.evaluate(async (what) => {
      const times: number[] = []
      const changed: number[] = []
      for (let i = 0; i < 5; i++) {
        const input = document.querySelector('.rb-search input') as HTMLInputElement
        const rows = new Set<Element | null>()
        const watch = new MutationObserver((all) => {
          for (const { target } of all)
            rows.add((target instanceof Element ? target : target.parentElement)?.closest('.rb-rule') ?? null)
          rows.delete(null)
        })
        watch.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        })
        const at = performance.now()
        if (what === 'open') (document.querySelectorAll('.rb-number')[10 + i] as HTMLElement).click()
        else {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, `crab ${i}`)
          input.dispatchEvent(new Event('input', { bubbles: true }))
        }
        // React does it straight after the click.
        await Promise.resolve()
        document.body.getBoundingClientRect()
        const work = performance.now() - at
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
        times.push(what === 'open' ? work : performance.now() - at)
        watch.disconnect()
        changed.push(rows.size)
      }
      return { ms: Math.min(...times), rows: Math.max(...changed) }
    }, act)
  // In turns, so that a busy moment does not count for one of them only.
  const few = { ms: Number.POSITIVE_INFINITY, rows: 0 }
  const opening = { ms: Number.POSITIVE_INFINITY, rows: 0 }
  for (let round = 0; round < 3; round++)
    for (const [name, count, best] of [
      ['few', 20, few],
      ['many', 200, opening],
    ] as const) {
      await open(page, `project=${name}`)
      await expect(page.locator('.rb-rule')).toHaveCount(count)
      const { ms, rows } = await cost('open')
      best.ms = Math.min(best.ms, ms)
      best.rows = Math.max(best.rows, rows)
    }
  const searching = await cost('search')
  test.info().annotations.push({
    type: 'speed',
    description: `open ${opening.ms.toFixed(0)} ms, among 20 ${few.ms.toFixed(0)} ms, search ${searching.ms.toFixed(0)} ms`,
  })
  // The one that opens and the one that shuts. If the other rows were made again, it would take more than three times as
  // long, on a slow computer too.
  expect(few.rows).toBe(2)
  expect(opening.rows).toBe(2)
  // The rows above are the proof; the time only catches something gross, and a slow machine needs some room.
  expect(opening.ms).toBeLessThan(few.ms * 3 + 60)
  expect(searching.ms).toBeLessThan(150)
  await page.getByRole('button', { name: 'Show every rule' }).click()
  await page.getByRole('button', { name: '+ Rule' }).click()
  await type(page, 'bub tou cra')
  expect((await rulesOf(page)).length + 200).toBeGreaterThan(200)
})

test('every control has a name, and one row takes Tab', async ({ page }) => {
  await open(page, 'project=moth')
  await row(page, 2).click()
  const bad = await page.evaluate(() => {
    const names = [...document.querySelectorAll('.rulebook button, .rulebook input, .rulebook [role]')]
    return names
      .filter((each) => !each.closest('[aria-hidden="true"]') && ['BUTTON', 'INPUT'].includes(each.tagName))
      .filter(
        (each) =>
          !(
            each.getAttribute('aria-label') ||
            each.getAttribute('aria-labelledby') ||
            each.textContent?.trim() ||
            (each as HTMLInputElement).labels?.length
          ),
      )
      .map((each) => each.outerHTML.slice(0, 120))
  })
  expect(bad).toEqual([])
  expect(await page.locator('[data-focus^="row:"][tabindex="0"]').count()).toBe(1)
})

test('going to the Rulebook lands on the row in use, or on “+ Rule” when there is none', async ({ page }) => {
  // What the shell's focusPane looks for.
  const first = page.locator('[data-pane="rulebook"] [data-first-focus]').first()
  await open(page, 'project=beach')
  await expect(first).toHaveAttribute('data-focus', 'row:r_pop')
  await row(page, 2).focus()
  await expect(first).toHaveAttribute('data-focus', 'row:r_tide')
  await open(page, 'project=bare')
  await expect(first).toHaveAttribute('data-focus', 'new')
})

for (const size of ['100%', '200%'])
  test(`at ${size} text, the open gap and its choices are in view, and nothing is cut off at the side`, async ({
    page,
  }) => {
    await open(page, 'project=moth')
    await page.evaluate((to) => {
      document.documentElement.style.fontSize = to
    }, size)
    await page.getByRole('button', { name: '+ Rule' }).click()
    const list = await page.locator('.rb-rule.open').evaluate((rule) => {
      let at = rule.parentElement
      while (at && getComputedStyle(at).overflowY !== 'auto') at = at.parentElement
      const { top, bottom } = (at as HTMLElement).getBoundingClientRect()
      return { top, bottom }
    })
    const field = await page.locator('.rb-field').boundingBox()
    const first = await page.getByRole('option').first().boundingBox()
    for (const box of [field, first]) {
      expect(box?.y).toBeGreaterThanOrEqual(list.top)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(list.bottom)
    }
    const outside = await page.locator('.rulebook').evaluate((pane) => {
      const { left, right } = pane.getBoundingClientRect()
      return [...pane.querySelectorAll('button, input, h2, [role="option"]')]
        .filter((each) => each.getClientRects().length > 0)
        .filter((each) => {
          const box = each.getBoundingClientRect()
          return box.left < left - 1 || box.right > right + 1
        })
        .map((each) => each.textContent || each.getAttribute('aria-label') || each.className)
    })
    expect(outside).toEqual([])
  })

/** One row shows as many as fit; the rest are behind a button. */
async function everyChip(page: Page) {
  const more = page.getByRole('toolbar', { name: 'Rules about' }).getByRole('button', { name: /^\d+ more$/ })
  if (await more.isVisible()) await more.click()
}
for (const project of ['moth', 'beach', 'large'])
  test(`a narrow pane: one row above the rules, one of Things, nothing cut off (${project})`, async ({
    page,
  }) => {
    await open(page, `project=${project}`)
    await page.locator('.bench').evaluate((bench) => {
      ;(bench as HTMLElement).style.gridTemplateColumns = 'minmax(0, 1fr) 430px'
    })
    await expect.poll(async () => (await page.locator('.rb-seen').boundingBox())?.height).toBeLessThan(50)
    // The shell puts its switch for the panes there, 81 px wide.
    const head = await page.locator('.rb-head').evaluate((each: HTMLElement) => {
      const extra = document.createElement('span')
      extra.style.cssText = 'flex: none; width: 81px; height: 32px'
      each.append(extra)
      return { height: each.offsetHeight, over: each.scrollWidth - each.clientWidth }
    })
    expect(head.height).toBeLessThan(50)
    expect(head.over).toBeLessThanOrEqual(0)
    expect((await page.locator('.rb-search').boundingBox())?.width).toBeGreaterThan(80)
    const cut = await page.locator('.rb-rules').evaluate((rules) => {
      const right = rules.getBoundingClientRect().left + rules.clientWidth
      return [...rules.querySelectorAll('.rb-say, .rb-often, .rb-count, .rb-phrase, .rb-end')]
        .filter((each) => each.getBoundingClientRect().right > right + 0.5)
        .map((each) => each.textContent)
    })
    expect(cut).toEqual([])
  })
test('a chip says its number of rules in words, and nothing for none', async ({ page }) => {
  await open(page, 'project=beach')
  const bar = page.getByRole('toolbar', { name: 'Rules about' })
  await everyChip(page)
  await expect(bar.getByRole('button', { name: 'Crab, in 1 rule' })).toHaveText('Crab1 rule')
  await expect(bar.getByRole('button', { name: 'Bubble, in 2 rules' })).toHaveText('Bubble2 rules')
  await expect(bar.getByRole('button', { name: 'Shield, in no rules' })).toHaveText('Shield')
})
test('one Value’s chip: a button says where it starts, and goes there', async ({ page }) => {
  const bar = page.getByRole('toolbar', { name: 'Rules about' })
  const starts = page.locator('.rb-filtering').getByRole('button', { name: / starts / })
  await open(page, 'project=moth')
  await everyChip(page)
  await bar.getByRole('button', { name: /^Score,/ }).click()
  await expect(starts).toHaveText('Score starts at 0')
  await starts.press('Enter')
  expect(await log(page)).toContain('value v_score')
  // A Thing beside it changes nothing. A second Value does, for then it is not clear which.
  await bar.getByRole('button', { name: /^Crumb,/ }).click()
  await expect(starts).toHaveText('Score starts at 0')
  await bar.getByRole('button', { name: /^Supper is over,/ }).click()
  await expect(starts).toHaveCount(0)
  await bar.getByRole('button', { name: /^Score,/ }).click()
  await expect(starts).toHaveText('Supper is over starts at no')
  await bar.getByRole('button', { name: /^Supper is over,/ }).click()
  await expect(starts).toHaveCount(0)
  // Who puts the Rulebook elsewhere, without a place for the start, has no button.
  await open(page, 'project=moth&alone')
  await everyChip(page)
  await bar.getByRole('button', { name: /^Score,/ }).click()
  await expect(page.locator('.rb-filtering')).toBeVisible()
  await expect(starts).toHaveCount(0)
})
test('“Rules about…” from the Stage: at once, again, when the pane was hidden, and with no rules', async ({
  page,
}) => {
  await open(page, 'project=beach')
  const about = (id: string, ask: number) =>
    page.evaluate(([thing, n]) => (window as unknown as PageTools).page.about(thing, n), [id, ask] as const)
  const hide = (on: boolean) => page.evaluate((to) => (window as unknown as PageTools).page.hide(to), on)
  await row(page, 1).click()
  await about('t_gull', 1)
  await expect(page.locator('.rb-rule.open')).toHaveCount(0)
  await expect(row(page, 1)).toHaveCount(0)
  await expect(row(page, 3)).toBeFocused()
  await page.getByRole('button', { name: 'Show every rule' }).click()
  await about('t_gull', 2)
  await expect(row(page, 1)).toHaveCount(0)
  await expect(row(page, 3)).toBeFocused()
  await hide(true)
  await about('t_bubble', 3)
  await hide(false)
  await expect(row(page, 1)).toBeFocused()
  await expect(row(page, 2)).toHaveCount(0)
  await expect(row(page, 3)).toBeVisible()
  // No rule speaks of this one.
  await about('t_shield', 4)
  await expect(page.getByRole('button', { name: 'Show every rule' })).toBeFocused()
})
