// What is remembered of a search that found nothing.
import { expect, test } from 'vitest'
import { withWord } from './missed-words.ts'

test('the whole word stays, not the letters on the way to it, and each word once', () => {
  expect(withWord(['pist', 'quiz'], ' Pistol ')).toEqual(['pistol', 'quiz'])
  expect(withWord(['pistol', 'quiz'], 'quiz')).toEqual(['quiz', 'pistol'])
  expect(withWord(['quiz'], 'ab')).toEqual(['quiz'])
})
