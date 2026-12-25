import { indexProject, type ProjectDoc, validate } from '@knockabout/model'
import { expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import type { Reading } from '../rulebook/sentence.ts'
import { scoreCounter } from './make.ts'
import { nameIn, shownWords, typedWords } from './value-words.ts'

const withValues = (...names: string[]): ProjectDoc => ({
  ...beach([]),
  values: names.map((name, i) => ({ id: `v_${i}`, name, type: 'number', start: 0 })),
})
const reading = (project: ProjectDoc): Reading => ({
  ...{ project, index: indexProject(project), book: 'shared', ground: 'flat' },
})

test('a known name in brackets becomes the Value, and reads the same again', () => {
  const now = reading(withValues('Score', 'High score'))
  const words = typedWords(now, 'You have [Score] of [High score]!')
  expect(words).toEqual({ f: '"You have " & [v_0] & " of " & [v_1] & "!"' })
  expect(shownWords(now, words)).toBe('You have [Score] of [High score]!')
})
test('small letters are no matter', () => {
  expect(typedWords(reading(withValues('Score')), '[score]')).toEqual({ f: '"" & [v_0]' })
})
test('an unknown or half-typed name stays as it was typed', () => {
  const now = reading(withValues())
  for (const text of ['[Score]', 'Score [Sc', 'a [ b', '[]', 'plain']) {
    expect(typedWords(now, text)).toBe(text)
    expect(shownWords(now, text)).toBe(text)
  }
})
test('which name it offers', () => {
  const project = withValues('Score')
  expect(nameIn(project, 'Points: [Points]')).toEqual({ name: 'Points', isKnown: false })
  expect(nameIn(project, '[score]')).toEqual({ name: 'score', isKnown: true })
  for (const none of ['Score', '[]', '[1 + 2]', '[[Score]', '[Score', { f: '[v_0]' }])
    expect(nameIn(project, none)).toBeNull()
})
test('a score counter brings a Score, uses one that is there, and leaves other kinds alone', () => {
  const empty = withValues()
  const first = scoreCounter(empty, '#ffffff')
  expect(first.values).toMatchObject([{ name: 'Score', type: 'number', start: 0 }])
  const project = {
    ...empty,
    values: first.values,
    things: [...empty.things, first.thing],
  }
  expect(first.thing.text?.colour).not.toBe('#ffffff')
  const checked = validate(project)
  expect(checked.ok && checked.findings).toEqual([])
  expect(shownWords(reading(project), first.thing.text?.content as { f: string })).toBe('Score [Score]')
  const second = scoreCounter(project, '#000000')
  expect(second.values).toEqual([])
  expect(second.thing.text?.content).toEqual(first.thing.text?.content)
  expect(second.thing.name).toBe('Score counter 2')
  const [value] = project.values
  const words = { ...project, values: [{ ...value, type: 'text' as const, start: '' }] } as ProjectDoc
  expect(scoreCounter(words, '#000000').values).toMatchObject([{ name: 'Score 2', type: 'number' }])
})
