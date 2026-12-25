import { expect, test } from 'vitest'
import { isCalled, search, slips } from './search.ts'

const items = [
  { name: 'Coin', words: 'money gold round' },
  { name: 'Ghost', words: 'spirit boo' },
  { name: 'Ogre', words: 'big green' },
  { name: 'Cat', words: 'pet kitten' },
  { name: 'Explosion', words: 'bang fire' },
  { name: 'Puddle', words: 'water wet' },
  { name: 'Golden key', words: 'open' },
]
const names = (typed: string) => search(items, typed).map(({ name }) => name)

test('nothing typed: everything, in its own order', () => {
  expect(names('  ')).toEqual(items.map(({ name }) => name))
})
test('by its name first, then by its words; more than one, and beginnings', () => {
  expect(names('coins')).toEqual(['Coin'])
  expect(names('gold')).toEqual(['Coin', 'Golden key'])
  expect(names('KEY gol')).toEqual(['Golden key'])
  expect(names('expl')).toEqual(['Explosion'])
})
test('by what other people call it', () => {
  expect(names('scary')).toEqual(['Ghost'])
  expect(names('halloween')).toEqual(['Ghost'])
  expect(isCalled(items[1]!, 'scary')).toBe(false)
  expect(isCalled(items[1]!, 'boo')).toBe(true)
})
test('with a slip of the finger, but only if nothing else is found', () => {
  expect(names('expolsion')).toEqual(['Explosion'])
  expect(names('gohst')).toEqual(['Ghost'])
  expect(names('cat')).toEqual(['Cat'])
  expect(names('xyzzy')).toEqual([])
  expect(names('ct')).toEqual([])
  // What the tool that looks for holes asks: help must not hide that there is no paddle.
  expect(search(items, 'poddle', false)).toEqual([])
})
test('two letters in each other’s place are one slip', () => {
  expect(slips('ghost', 'gohst', 2)).toBe(1)
  expect(slips('ghost', 'ghosts', 2)).toBe(1)
  expect(slips('ghost', 'castle', 2)).toBe(3)
})
test('a kind is found by its own name, but does not bring all that is like it', () => {
  const stall = { name: 'Stall', words: 'shop', group: 'Ground and blocks' }
  expect(search([stall], 'blocks')).toEqual([stall])
  expect(search([stall], 'brick')).toEqual([])
})
test('what is only like it stays away when enough is really called that', () => {
  const bricks = ['Red', 'Blue', 'Green', 'Gold', 'Grey', 'Pink'].map((colour) => ({
    name: `${colour} brick`,
    words: '',
  }))
  const crate = { name: 'Block', words: '' }
  expect(search([crate, ...bricks], 'brick')).toEqual(bricks)
  expect(search([crate, ...bricks.slice(1)], 'brick')).toContain(crate)
})
test('first what is called just that, then what is one, then what only begins so', () => {
  const list = [
    { name: 'Card', words: '' },
    { name: 'Street barrier', words: 'car park' },
    { name: 'Moon car', words: '' },
    { name: 'Car', words: '' },
  ]
  expect(search(list, 'car').map(({ name }) => name)).toEqual(['Car', 'Moon car', 'Street barrier', 'Card'])
})
