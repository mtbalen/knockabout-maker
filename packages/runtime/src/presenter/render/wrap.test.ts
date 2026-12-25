import { expect, it } from 'vitest'
import { wrapText } from './wrap.ts'

/** Every letter is one wide. */
const lines = (text: string, width: number) =>
  wrapText(text, width, (part) => part.length).map((line) => line.text)
it('breaks between words, and keeps the breaks that were typed', () => {
  expect(lines('one two three', 7)).toEqual(['one two', 'three'])
  expect(lines('one\n\ntwo', 9)).toEqual(['one', '', 'two'])
})
it('breaks a word only if it is wider than a line', () => {
  expect(lines('a wonderful day', 5).every((line) => line.length <= 5)).toBe(true)
  expect(lines('a wonderful day', 5).join('').replaceAll(' ', '')).toBe('awonderfulday')
})
it('says where each line begins', () => {
  const text = 'one two three four'
  for (const { text: line, at } of wrapText(text, 8, (part) => part.length))
    expect(text.slice(at, at + line.length)).toBe(line)
})
it('never splits a letter made of two halves', () => {
  expect(lines('😀😀😀', 2).every((line) => !/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(line))).toBe(true)
})
