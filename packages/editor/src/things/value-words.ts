// Between the words of a Thing and what is typed for them: "Score [Score]" shows the Value called Score.
import { newId, type ProjectDoc, type ValueDef } from '@knockabout/model'
import { readWords, wordsToText } from '../rulebook/formula-text.ts'
import type { Reading } from '../rulebook/sentence.ts'
import { chance } from './make.ts'

export type Words = string | { f: string }

/** What the field shows. A bracket that names nothing is shown as it was typed. */
export function shownWords(reading: Reading, words: Words): string {
  return typeof words === 'string' && !readWords(reading, words).ok ? words : wordsToText(reading, words)
}
/** What typed words become. Nothing typed is ever lost: with a name we do not know, all of it stays plain words. */
export function typedWords(reading: Reading, text: string): Words {
  const read = readWords(reading, text)
  if (!read.ok) return text
  return typeof read.value === 'object' ? (read.value as { f: string }) : String(read.value ?? '')
}
const NAME = /^\p{L}[\p{L}\p{N} ’'-]{0,59}$/u
/** The first [Name] in plain words, and whether the game has a Value called that. */
export function nameIn(project: ProjectDoc, words: Words): { name: string; isKnown: boolean } | null {
  if (typeof words !== 'string') return null
  for (const [, inside = ''] of words.matchAll(/(?<!\[)\[([^[\]]*)\]/g)) {
    const name = inside.trim()
    if (!NAME.test(name)) continue
    return { name, isKnown: project.values.some((def) => def.name.toLowerCase() === name.toLowerCase()) }
  }
  return null
}
/** For the example under the field. */
export const firstName = (text: string | null) => /\[([^[\]]+)\]/.exec(text ?? '')?.[1] ?? 'Score'
export const newNumber = (name: string): ValueDef => ({
  ...{ id: newId('value', chance), name, type: 'number', start: 0 },
})
