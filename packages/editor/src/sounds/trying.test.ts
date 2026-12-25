import type { Asset, AssetId, ProjectDoc } from '@knockabout/model'
import { expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { withFiles } from './commands.ts'
import { createTrying, usesOfSound } from './trying.ts'

const sound = (id: string, name = id): Asset =>
  ({ id: `a_${id}`, name, kind: 'sound', file: `assets/${name}.wav` }) as Asset
const [old, one, two] = [sound('old'), sound('one'), sound('two')]
const start = (...assets: Asset[]): ProjectDoc => ({ ...beach([]), assets })
const names = ({ assets }: ProjectDoc) => assets.map(({ name }) => name)

test('only the last that was tried stays', () => {
  let project = start(old)
  const trying = createTrying(project.assets)
  project = withFiles(project, trying.only(one))
  expect(names(project)).toEqual(['old', 'one'])
  project = withFiles(project, trying.only(two))
  expect(names(project)).toEqual(['old', 'two'])
  // One that was there already goes away for nobody.
  project = withFiles(project, trying.only(old))
  expect(names(project)).toEqual(['old'])
  project = withFiles(project, trying.only(one))
  expect(names(withFiles(project, trying.only(null)))).toEqual(['old'])
})
test('one that was replaced comes back when something else is tried', () => {
  const trying = createTrying([old])
  const changed = { ...old, name: 'louder' }
  const project = withFiles(start(old), trying.only(changed))
  expect(names(project)).toEqual(['louder'])
  expect(names(withFiles(project, trying.only(one)))).toEqual(['old', 'one'])
  expect(names(withFiles(project, trying.only(null)))).toEqual(['old'])
  expect(names(withFiles(project, trying.only(old)))).toEqual(['old'])
})
test('what is settled stays', () => {
  const trying = createTrying([])
  let project = withFiles(start(), trying.only(one))
  trying.settle(project.assets)
  expect(trying.before()).toEqual([one])
  project = withFiles(project, trying.only(two))
  expect(names(project)).toEqual(['one', 'two'])
  expect(names(withFiles(project, trying.only(null)))).toEqual(['one'])
})
test('no change is the same project', () => {
  const project = start(old)
  expect(withFiles(project, { bring: [old], drop: ['a_gone' as AssetId] })).toBe(project)
})
test('uses are counted by the whole id, and its own record is none', () => {
  const project = { ...start(old), title: 'a_old a_older', values: ['a_old', { x: 'a_old' }, 'a_olds'] }
  expect(usesOfSound(project as never, 'a_old' as AssetId)).toBe(2)
  expect(usesOfSound(start(old), 'a_old' as AssetId)).toBe(0)
})
