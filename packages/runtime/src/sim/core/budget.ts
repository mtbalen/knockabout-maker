// Spec 03 section 10. Counts, never time, so a runaway rule stops at the same place everywhere.
import { MAX_COPIES } from '@knockabout/model'

export const BUDGETS = {
  loops: 10_000,
  tests: 200_000,
  formulaParts: 200_000,
  actions: 50_000,
  /** Sounds and bursts asked for by actions of their own. */
  effects: 64,
  pairsTested: 500_000,
  pairsReported: 50_000,
} as const
export type BudgetName = keyof typeof BUDGETS

/** Reaching one of these only makes "create" do nothing. The rule carries on. */
export const COPIES_A_STEP = 1_000
export const COPIES_ALIVE = MAX_COPIES
/** More juice in one step is dropped. It never costs a rule anything: spec 07 section 1. */
export const JUICE_A_STEP = 64
export const TEXT_LENGTH = 10_000
export const SPEECH_LINES = 32

export interface BudgetState {
  spent: Record<BudgetName, number>
  /** What the top rule being run has spent, with all that is nested in it. Together they may use half of any budget. */
  byRule: Record<BudgetName, number>
  /** Grows with every sum spent, so that whoever copies these numbers can see whether they still hold. */
  spends: number
  created: number
  /** Copies removed this step that are still in the list. */
  removed: number
}
const none = (): Record<BudgetName, number> => ({
  loops: 0,
  tests: 0,
  formulaParts: 0,
  actions: 0,
  effects: 0,
  pairsTested: 0,
  pairsReported: 0,
})
export const newBudget = (): BudgetState => ({
  ...{ spent: none(), byRule: none(), spends: 0, created: 0, removed: 0 },
})
export const BUDGET_NAMES: readonly BudgetName[] = Object.freeze(Object.keys(BUDGETS) as BudgetName[])
/** `names` are those that the rule before has spent from. */
export function clearRuleBudget({ byRule }: BudgetState, names = BUDGET_NAMES): void {
  for (const name of names) byRule[name] = 0
}
/** How much may still be spent, by the rule being run or by anyone. */
export function leftOf(budget: BudgetState, name: BudgetName, inRule: boolean): number {
  const all = BUDGETS[name] - budget.spent[name]
  return inRule ? Math.min(all, BUDGETS[name] / 2 - budget.byRule[name]) : all
}
/** False if the count would pass a limit. Then nothing is spent. */
export function takeBudget(budget: BudgetState, name: BudgetName, count: number, inRule: boolean): boolean {
  if (count > leftOf(budget, name, inRule)) return false
  budget.spends++
  budget.spent[name] += count
  if (inRule) budget.byRule[name] += count
  return true
}
