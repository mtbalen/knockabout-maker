import { ACTION_BY_ID, CONDITION_BY_ID, type ProjectDoc, type Rule, type Rulebook } from '@knockabout/model'
import { expect, type Page } from '@playwright/test'

export async function open(page: Page, query: string) {
  const problems: string[] = []
  page.on('pageerror', (error) => {
    // WebKit says this once when React Aria measures a list as it opens. It was watched: it does not go on.
    if (error.message !== 'ResizeObserver loop completed with undelivered notifications.')
      problems.push(String(error))
  })
  await page.goto(`/?${query}`)
  await expect(page.getByRole('heading', { name: 'Rulebook' })).toBeVisible()
  return problems
}
export interface PageTools {
  page: {
    about(id: string, ask: number): void
    hide(on: boolean): void
    addThing(id: string): void
    dropThing(id: string): void
    play(step: number, scene?: string): void
    phase(phase: 'playing' | null): void
    bench: { view: { get(): { scene: string }; set(change: { scene: string }): void } }
    project(): ProjectDoc
    log: string[]
    speech: unknown
  }
}
export const project = (page: Page): Promise<ProjectDoc> =>
  page.evaluate(() => (window as unknown as PageTools).page.project())
export const log = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as PageTools).page.log)
export const rulesOf = async (page: Page): Promise<Rulebook['items']> =>
  (await project(page)).scenes[0]?.rules.items ?? []
export async function ruleAt(page: Page, at: number): Promise<Rule> {
  const all = (await rulesOf(page)).flatMap((row) => (row.kind === 'section' ? row.items : [row]))
  const found = all.filter((row) => row.kind === 'rule')[at - 1]
  if (!found) throw new Error(`There is no rule ${at}.`)
  return found
}
/** Without ids, which are new each time, and with the defaults that a missing parameter stands for. */
export const plain = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (key, inner) => {
      if (key === 'id') return undefined
      const entry = CONDITION_BY_ID.get(inner?.test) ?? ACTION_BY_ID.get(inner?.act)
      if (!entry) return inner
      const usual = Object.entries(entry.params).flatMap(([name, spec]) =>
        spec.default === undefined || spec.default === null ? [] : [[name, spec.default]],
      )
      const all = { ...Object.fromEntries(usual), ...inner.with }
      return { ...inner, with: Object.fromEntries(Object.entries(all).sort()) }
    }),
  )

export const row = (page: Page, number: number) =>
  page.getByRole('button', { name: new RegExp(`^Rule ${number}\\. `) })
export const field = (page: Page) => page.locator('.rb-field')
export const choose = (page: Page, name: string) => page.getByRole('option', { name, exact: true }).click()
export const undo = (page: Page) => page.getByRole('button', { name: /^Undo/ })
export async function type(page: Page, words: string, key = 'Enter') {
  await field(page).pressSequentially(words)
  await page.keyboard.press(key)
}
