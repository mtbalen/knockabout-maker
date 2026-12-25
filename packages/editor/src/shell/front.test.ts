import { expect, test } from 'vitest'
import { frontOf } from './front.ts'
import type { Sample } from './samples.ts'

const file = (name: string, whole = false): Sample => ({
  ...{ name, whole, about: '', picture: null },
  from: { title: name, file: `samples/${name}.knock`, bytes: 1, rules: 1, by: [] },
})
const moth: Sample = { name: 'Moth', about: '', picture: null, from: { start: 'moth' } }
const all = [
  moth,
  file('Socks'),
  file('Slush'),
  file('Bolts', true),
  file('Loaf', true),
  file('Honest', true),
]
const names = (last: string | null) => {
  const front = frontOf(all, last)
  return [front?.big.name, ...(front?.more ?? []).map(({ name }) => name)]
}

test('each large game has its turn at the top, and the others stand beside it', () => {
  expect(names(null)).toEqual(['Bolts', 'Loaf', 'Honest', 'Socks'])
  expect(names('Bolts')).toEqual(['Loaf', 'Bolts', 'Honest', 'Socks'])
  expect(names('Loaf')).toEqual(['Honest', 'Bolts', 'Loaf', 'Socks'])
  expect(names('Honest')).toEqual(names(null))
  expect(names('one that has gone')).toEqual(names(null))
})
test('a build without large games shows a small one, and one without files shows what it has', () => {
  expect(frontOf(all.slice(0, 3), 'Slush')).toMatchObject({
    big: { name: 'Socks' },
    more: [{ name: 'Slush' }],
  })
  expect(frontOf([moth], null)).toEqual({ big: moth, more: [] })
  expect(frontOf([], null)).toBeNull()
})
