/** The same for one and for many. */
const SAME = /^(?:fish|sheep|deer|moose|bison|squid|salmon|trout|series|species|\w*craft)$/i
const ODD: Readonly<Record<string, string>> = {
  ...{ child: 'children', person: 'people', ox: 'oxen', mouse: 'mice', louse: 'lice', goose: 'geese' },
  ...{ foot: 'feet', tooth: 'teeth', die: 'dice', cactus: 'cacti', leaf: 'leaves', loaf: 'loaves' },
  ...{ thief: 'thieves', half: 'halves', calf: 'calves', knife: 'knives', life: 'lives', wife: 'wives' },
  ...{ potato: 'potatoes', tomato: 'tomatoes', hero: 'heroes', echo: 'echoes', torpedo: 'torpedoes' },
  ...{ volcano: 'volcanoes', quiz: 'quizzes' },
}
/** Ends that may have something before them: "snowman", "werewolf", "bookshelf". */
const ENDS: readonly [RegExp, string][] = [
  [/(?<!^(?:hu|ger|ro|sha|ot|tali|cai))man$/i, 'men'],
  [/(?<=^|were|dire )wolf$/i, 'wolves'],
  [/shelf$/i, 'shelves'],
  [/^(?:elf|self)$/i, 'elves'],
]
function pluralWord(word: string): string {
  const known = ODD[word.toLowerCase()]
  if (known) return known
  if (SAME.test(word)) return word
  for (const [end, many] of ENDS) if (end.test(word)) return word.replace(end, many)
  // "Stairs" and "Clouds" are many already; a Glass, a Bus, a Gas and an Iris are not.
  if (/[^aious]s$/i.test(word)) return word
  if (/(?:s|x|z|ch|sh)$/i.test(word)) return `${word}es`
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`
  return `${word}s`
}
/** "Torches", "Red Fish", "Butterflies". What the maker says in Details comes first. */
export function pluralOf({ name, plural }: { name: string; plural?: string }): string {
  if (plural) return plural
  const last = /[A-Za-z]+$/.exec(name)?.[0]
  if (!last) return `${name}s`
  const many = pluralWord(last)
  const kept = last[0] === last[0]?.toUpperCase() ? `${many[0]?.toUpperCase()}${many.slice(1)}` : many
  const isLoud = last.length > 1 && last === last.toUpperCase()
  return name.slice(0, name.length - last.length) + (isLoud ? many.toUpperCase() : kept)
}
/** "3 Crabs", "1 Crab", "5 Sheep". */
export function countOf(count: number, thing: { name: string; plural?: string }): string {
  return `${count} ${count === 1 ? thing.name : pluralOf(thing)}`
}
