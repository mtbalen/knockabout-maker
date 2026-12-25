import { expect, it } from 'vitest'
import { chosen } from './store-golden.ts'

it.each([['rules'], ['games'], ['core', '--change-core'], ['maths', '--change-maths']])(
  'stores %s %s',
  (...args) => {
    expect(chosen(args.filter(Boolean))).toEqual({ group: args[0] })
  },
)
it.each([
  [],
  ['all'],
  ['core'],
  ['maths'],
  ['core', '--change-maths'],
  ['rules', 'core'],
  ['rules', '--change-core'],
  ['toString'],
])('stores nothing for %s %s', (...args) => {
  expect(chosen(args.filter(Boolean))).toHaveProperty('problem')
})
