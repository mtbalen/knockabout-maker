// The pictures that can be chosen, with the words that find them. No screen in here: tools/shelf/holes.ts reads it too.
import { type Drawing, PICTURES } from '../things/drawings.ts'
import { type Library, type LibraryMusic, type LibrarySet, type LibrarySound, MOODS } from './library.ts'
import type { Findable } from './search.ts'

/** One picture to choose. */
export interface Entry extends Findable {
  key: string
  group: string
  kind: 'thing' | 'tiles' | 'backdrop'
  from: { drawing: (typeof PICTURES)[number] } | { set: LibrarySet; n: number }
}
/** Our first pictures have groups of their own, from before there was a Shelf. */
const GROUPS: Record<string, string> = {
  ...{ Characters: 'People', Monsters: 'Creatures', 'In the way': 'Ground and blocks' },
  ...{ 'To collect': 'Pick-ups', 'To show the way': 'Buttons and signs', Outside: 'Nature' },
  Space: 'Vehicles',
}
const groupOf = ({ name, group = '' }: Drawing) =>
  name === 'Mothball' ? 'Dangers' : (GROUPS[group] ?? 'Pick-ups')
export const BASICS = PICTURES.map(
  (drawing): Entry => ({
    ...{ key: drawing.name, name: drawing.name, kind: 'thing', from: { drawing } },
    group: groupOf(drawing),
    words: `${groupOf(drawing) === 'Creatures' ? 'monster ' : ''}${drawing.words ?? ''}`,
  }),
)
const entries = new WeakMap<LibrarySet, Entry[]>()
export function entriesOf(set: LibrarySet): Entry[] {
  let found = entries.get(set)
  if (!found) {
    found = set.items.flatMap(({ id, name, kind, group = '', words = [] }, n): Entry[] =>
      kind === 'thing' || kind === 'tiles' || kind === 'backdrop'
        ? [
            {
              key: id,
              name,
              kind,
              group,
              words: `${words.join(' ')} ${set.title}`,
              from: { set, n },
            },
          ]
        : [],
    )
    entries.set(set, found)
  }
  return found
}
export const ORDER = [
  ...['People', 'Creatures', 'Pick-ups', 'Food', 'Ground and blocks', 'Tiles', 'Backdrops', 'Buildings'],
  ...['Nature', 'Furniture', 'Vehicles', 'Machines', 'Dangers', 'Shots and effects', 'Buttons and signs'],
]

export const moodName = (mood: string): string => MOODS.find(([id]) => id === mood)?.[1] ?? mood
export const wordsOfSound = ({ group, words, about }: LibrarySound) => `${group} ${words} ${about}`
export const wordsOfMusic = ({ mood, words, about }: LibraryMusic) => `${mood} ${words} ${about} music`

/** The names of all that is shown are different. What comes first keeps its name, and our first ones become "Simple bat". */
export function named(parts: readonly (readonly Entry[])[], titles: readonly string[]): Entry[][] {
  const taken = new Set<string>()
  return parts.map((list, n) =>
    list.map((entry) => {
      const low = `${entry.name.slice(0, 1).toLowerCase()}${entry.name.slice(1)}`
      const name = !taken.has(entry.name)
        ? entry.name
        : 'drawing' in entry.from
          ? `Simple ${low}`
          : `${entry.name}, ${titles[n]?.toLowerCase()}`
      taken.add(name)
      return name === entry.name ? entry : { ...entry, name }
    }),
  )
}
const lists = new WeakMap<object, Findable[]>()
function once(of: object, make: () => Findable[]): Findable[] {
  const made = lists.get(of) ?? make()
  lists.set(of, made)
  return made
}
export const soundsOf = ({ sounds }: Library) =>
  once(sounds, () => sounds.map((item) => ({ name: item.name, words: wordsOfSound(item) })))
export const musicOf = ({ music }: Library) =>
  once(music, () => music.map((item) => ({ name: item.name, words: wordsOfMusic(item) })))

/** "Animals side-on" where all are seen from the side: the switch above the list says that already. */
export const plainTitle = (title: string): string =>
  title.replace(/ (side-on|isometric|from above|from the side)$/, '')
/** Those that are shown first, under the names that they have in their sets. */
export function firstOnes({ first }: Library, view: 'side' | 'top' | 'isometric', all: readonly Entry[]) {
  return first[view].flatMap((id) => all.find(({ key }) => key === id) ?? [])
}
