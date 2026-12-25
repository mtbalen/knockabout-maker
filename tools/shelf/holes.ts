// node tools/shelf/holes.ts [--all]
// Which words that a child is likely to type find nothing in the Shelf, as it is built now? It searches as the editor
// does, but without its help for slips of the finger: that "paddle" finds a puddle does not fill the hole.
import { readFileSync } from 'node:fs'
import { BASICS, entriesOf, musicOf, soundsOf } from '../../packages/editor/src/shelf/entries.ts'
import type { Library } from '../../packages/editor/src/shelf/library.ts'
import { isCalled, search } from '../../packages/editor/src/shelf/search.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const library = JSON.parse(read('../../shelf/built/now/library.json')) as Library
const { sets } = library
const pictures = [...BASICS, ...sets.flatMap(entriesOf)]
const heard = [...soundsOf(library), ...musicOf(library)]
const topics = read('./child-words.txt')
  .trim()
  .split('\n')
  .map((line) => {
    const [topic = '', words = ''] = line.split(': ')
    return { topic, words: [...new Set(words.split(' '))] }
  })
const all = new Set(topics.flatMap(({ words }) => words))
const finds = (list: typeof heard, word: string) => search(list, word, false).slice(0, 3)
const nothing = new Set(
  [...all].filter((word) => !finds(pictures, word).length && !finds(heard, word).length),
)
/** For these it is enough to hear something. */
const HEARD = ['sounds', 'moods']
console.log(`${all.size} words. ${nothing.size} find nothing at all:`)
for (const { topic, words } of topics) {
  const none = words.filter((word) => nothing.has(word))
  if (none.length > 0) console.log(`  ${topic} (${none.length} of ${words.length}): ${none.join(' ')}`)
}
const silent = topics
  .filter(({ topic }) => !HEARD.includes(topic))
  .flatMap(({ words }) => words.filter((word) => !nothing.has(word) && !finds(pictures, word).length))
console.log(
  `${silent.length} more find a sound or music, but no picture:\n  ${[...new Set(silent)].join(' ')}`,
)
const nearly = [...all].filter((word) => {
  const found = search(pictures, word, false)
  return found.length > 0 && !found.some((item) => isCalled(item, word))
})
console.log(`${nearly.length} find a picture only by another word for them. Is it the same thing?`)
console.log(`  ${nearly.map((word) => `${word} (${search(pictures, word, false)[0]?.name})`).join(', ')}`)
if (process.argv.includes('--all'))
  for (const word of all)
    if (!nothing.has(word))
      console.log(
        `${word}: ${[...finds(pictures, word), ...finds(heard, word)].map(({ name }) => name).join(', ')}`,
      )
