import { expect, it } from 'vitest'
import { countOf, pluralOf } from './count.ts'

it.each([
  ['Crab', 'Crabs'],
  ['Fish', 'Fish'],
  ['Red Fish', 'Red Fish'],
  ['Torch', 'Torches'],
  ['Box', 'Boxes'],
  ['Moss', 'Mosses'],
  ['Bus', 'Buses'],
  ['Butterfly', 'Butterflies'],
  ['Key', 'Keys'],
  ['Snowman', 'Snowmen'],
  ['Human', 'Humans'],
  ['Wolf', 'Wolves'],
  ['Knife', 'Knives'],
  ['Mouse', 'Mice'],
  ['Hero', 'Heroes'],
  ['Photo', 'Photos'],
  ['Stairs', 'Stairs'],
  ['Spaceship', 'Spaceships'],
  ['my drawing', 'my drawings'],
  ['WITCH', 'WITCHES'],
  ['Crab 2', 'Crab 2s'],
  ['Étoile', 'Étoiles'],
  ['Roof', 'Roofs'],
])('many of %s: %s', (name, many) => expect(pluralOf({ name })).toBe(many))
it('the maker knows better', () => {
  expect(pluralOf({ name: 'Octopus', plural: 'Octopodes' })).toBe('Octopodes')
  expect(countOf(1, { name: 'Torch' })).toBe('1 Torch')
  expect(countOf(3, { name: 'Torch' })).toBe('3 Torches')
})
