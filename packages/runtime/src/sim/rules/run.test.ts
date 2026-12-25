// The budgets are counted here in larger sums, and read again only where somebody spent. This must allow and forbid
// exactly what counting everything each time would.
import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { beach } from '../../../../model/src/testing.ts'
import { BUDGET_NAMES, BUDGETS, type BudgetName, spend } from '../core/index.ts'
import { newGame, newWorld } from '../core/step.ts'
import { Run, Stopped } from './run.ts'

const name = fc.constantFrom(...BUDGET_NAMES)
const part = fc.oneof(fc.constantFrom(0, 0.1, 0.25, 0.5), fc.double({ min: 0, max: 0.6, noNaN: true }))
const turns = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: fc.record({ do: fc.constant('begin' as const) }) },
    { weight: 6, arbitrary: fc.record({ do: fc.constant('pay' as const), name, part }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('settle' as const) }) },
    // A function of sim/core that spends by itself, asked with must() or called as it is.
    { weight: 1, arbitrary: fc.record({ do: fc.constant('must' as const), name, part }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('core' as const), name, part }) },
  ),
  { minLength: 40, maxLength: 150 },
)

it('allows and spends what plain counting does', async () => {
  let [stopped, went] = [0, 0]
  await fc.assert(
    fc.property(turns, (all) => {
      const world = newWorld(newGame(beach()), { seed: 1 })
      const run = new Run(world)
      const none = () =>
        Object.fromEntries(BUDGET_NAMES.map((each) => [each, 0])) as Record<BudgetName, number>
      const spent = none()
      let mine = none()
      /** What is left, as it was when it was last read: a rule does not see at once what sim/core spends by itself. */
      let left = none()
      const read = () => {
        for (const each of BUDGET_NAMES)
          left[each] = Math.min(BUDGETS[each] - spent[each], BUDGETS[each] / 2 - mine[each])
      }
      const take = (each: BudgetName, count: number) => {
        spent[each] += count
        mine[each] += count
      }
      const begin = () => {
        run.settle()
        run.beginTop('r_one')
        mine = none()
        left = none()
        read()
      }
      begin()
      for (const turn of all) {
        if (turn.do === 'begin') begin()
        else if (turn.do === 'settle') run.settle()
        else {
          const count = Math.floor(BUDGETS[turn.name] * turn.part)
          if (turn.do === 'pay') {
            const may = count <= left[turn.name]
            let did = true
            try {
              run.pay(turn.name, count)
            } catch (fault) {
              expect(fault).toBeInstanceOf(Stopped)
              did = false
            }
            expect(did).toBe(may)
            if (may) {
              take(turn.name, count)
              left[turn.name] -= count
              went++
            } else {
              // The rule is over, and the next begins.
              stopped++
              begin()
            }
          } else {
            // Within what is allowed: what core does beyond that is told by its own tests.
            const free = Math.min(
              BUDGETS[turn.name] - spent[turn.name],
              BUDGETS[turn.name] / 2 - mine[turn.name],
            )
            const some = Math.floor(Math.min(count, Math.max(0, free)))
            if (turn.do === 'must') {
              run.must(turn.name, () => spend(world, turn.name, some))
              take(turn.name, some)
              read()
            } else {
              run.settle()
              expect(spend(world, turn.name, some)).toBe(true)
              take(turn.name, some)
              begin()
            }
          }
        }
        expect(run.testsLeft).toBe(left.tests)
      }
      run.settle()
      expect(world.budget.spent).toEqual(spent)
      expect(world.budget.byRule).toEqual(mine)
    }),
    { numRuns: 400, seed: 3 },
  )
  expect(stopped).toBeGreaterThan(300)
  expect(went).toBeGreaterThan(3000)
})
