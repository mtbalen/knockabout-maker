// Each group of cases runs inside the page, which draws and reads the pixels back.
import { expect, test } from '@playwright/test'

const GROUPS = [
  'pictures',
  'trimming',
  'coming',
  'arriving',
  'copies',
  'effects',
  'isometric',
  'speech',
  'pace',
  'stages',
]
/** Each of these is a test of its own: together they take a slow computer longer than one test may. */
const COMING = [
  'a Look takes room only where a Copy can have it, and is then there at once',
  'a Look that nobody could expect still comes, and the rest stays',
  'a scene that rules can go to is there at once, and nothing is made twice',
  'pages of a scene that can no longer come go',
  'a scene that comes without warning still comes',
  ...[205, 230, 260, 300, 350].map(
    (ms) => `one that comes after ${ms} ms, while it is being made ready, is whole`,
  ),
  'what is made ahead stops where memory ends, and gives way',
  'what gives way is what was made ahead, not what the new scene shares with the old',
  'a picture that was missing shows as soon as it is made ahead',
  'a file of the next scene that was missing, and comes with a new load',
  'files decoded ahead are not decoded again when their scene comes early',
  'a file decoded ahead is not used once another has taken its place',
  'files decoded ahead are let go when the game ends first',
  'a new size makes what is ahead again, once',
  'nothing stays behind when it ends, wherever it was',
]

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => 'tools' in window)
})
test('no group is left out', async ({ page }) => {
  expect(await page.evaluate(() => window.tools.names())).toEqual(GROUPS)
  expect(await page.evaluate(() => window.tools.cases('coming'))).toEqual(COMING)
})
const check = (title: string, group: string, only = '') =>
  test(title, async ({ page }) => {
    const faults: string[] = []
    page.on('pageerror', (fault) => faults.push(String(fault.stack)))
    const { count, wrong } = await page.evaluate(([name, one]) => window.tools.run(name, one), [
      group,
      only,
    ] as const)
    expect([...wrong, ...faults].join('\n')).toBe('')
    if (only) expect(count).toBe(1)
    else expect(count).toBeGreaterThan(0)
  })
for (const group of GROUPS) if (group !== 'coming') check(group, group)
for (const name of COMING) check(`coming: ${name}`, 'coming', name)
