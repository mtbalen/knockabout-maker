// Finding things in the library by everyday words, also with a slip of the finger.

/** What else people call the same thing. Any word of a row finds what has another word of that row. */
const LIKE = `
  spooky scary haunted ghost halloween creepy horror eerie monster spider skeleton dragon
  boss giant huge monster villain fight
  coin money gold treasure
  gem jewel diamond crystal ruby emerald
  enemy baddie bad monster villain foe opponent
  hero player character person guy man woman boy girl kid people
  gun shoot shot blaster laser fire weapon
  bullet shot arrow projectile missile
  bomb explosion explode boom blast bang dynamite
  car vehicle drive truck van bus racing
  boat ship sea sail
  plane aeroplane airplane jet fly
  rocket spaceship space ufo
  space alien planet star rocket
  tree forest wood nature plant bush
  flower plant garden
  house home building hut cottage
  castle knight medieval king queen tower fortress
  wall brick block stone
  floor ground tile grass
  platform ledge plank
  door gate entrance exit
  water sea river lake ocean wet rain
  fire flame burn hot lava torch
  ice snow cold winter frozen frost
  happy cheerful fun jolly silly funny
  funny silly comic clown goofy joke
  sad lose lost slow unhappy
  fast quick speed run chase race hurry
  calm quiet peaceful soft slow relax gentle sleepy
  tense danger careful sneak suspense worry
  win victory winner success hooray champion
  lose fail dead over defeat
  dead die down gone
  hurt hit ouch pain punch damage
  jump hop leap bounce spring
  walk step foot feet footstep run
  heart life health love
  food eat fruit snack hungry yummy
  sweet candy cake dessert sweets
  key lock unlock
  chest box treasure crate
  sword blade knight weapon
  magic wizard spell witch wand potion
  animal pet creature beast
  dog puppy
  cat kitten kitty
  bug insect beetle bee spider ant
  bird chicken duck owl crow
  dinosaur dino trex dragon lizard
  robot machine android droid
  button click press menu tap
  bell ring ding chime
  crowd audience people cheer clap applause
  whistle referee sport football
  sky cloud backdrop background scenery
  night dark moon stars
  town village city street
  desert sand western cowboy cactus
  beach sand sea island summer
  sign arrow way
  music song tune track
  title menu start intro theme
  engine motor vroom
  weather rain wind storm thunder
  door creak
  spike trap danger
  battle fight war boss hit
  kick punch hit
  exciting fast chase action adventure
  powerup power upgrade magic bonus
  gameover lose over defeat
  breakout brick
  breakout paddle
  pong paddle
  bunny rabbit hare
  ladybird ladybug beetle
  worm slug snail
  policeman police cop
  icecream cone
  bike bicycle motorbike motorcycle
  lorry truck
  taxi cab car
  present gift parcel
  sofa couch
  cupboard wardrobe
  phone telephone mobile
  tv television
  biscuit cookie
  chips fries
`
  .trim()
  .split('\n')
  .map((row) => row.trim().split(' '))

export const wordsOf = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
/** "coins" is "coin", "boxes" is "box", "ladies" is "lady". Rough, and the same for both sides. */
const one = (word: string) =>
  word.length > 4 && word.endsWith('ies')
    ? `${word.slice(0, -3)}y`
    : /(?:[sxz]|[cs]h)es$/.test(word)
      ? word.slice(0, -2)
      : word.length > 3 && /[^su]s$/.test(word)
        ? word.slice(0, -1)
        : word
const alike = new Map<string, Set<string>>()
for (const row of LIKE)
  for (const word of row) {
    const set = alike.get(one(word)) ?? new Set()
    for (const other of row) if (other !== word) set.add(one(other))
    alike.set(one(word), set)
  }

/** How many letters are wrong, missing, too many or in each other's place. Gives up above `most`. */
export function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let [before, last] = [[] as number[], Array.from({ length: b.length + 1 }, (_, i) => i)]
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      let least = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        least = Math.min(least, before[j - 2]! + 1)
      row.push(least)
    }
    if (Math.min(...row) > most) return most + 1
    ;[before, last] = [last, row]
  }
  return last[b.length]!
}

export interface Findable {
  name: string
  /** All other words that find it. */
  words: string
  /** Finds it too, but not by another word for the same: "brick" must not bring all of "Ground and blocks". */
  group?: string
}
interface Known {
  name: string[]
  words: string[]
  group: string[]
}
const known = new WeakMap<Findable, Known>()
function knownOf(item: Findable): Known {
  let found = known.get(item)
  if (!found) {
    const [name = [], words = [], group = []] = [item.name, item.words, item.group ?? ''].map((text) =>
      wordsOf(text).map(one),
    )
    found = { name, words, group }
    known.set(item, found)
  }
  return found
}
/** How well this word fits, from 0, not at all. */
function fit(word: string, { name, words, group }: Known): number {
  if (name.includes(word)) return name.length === 1 ? 7 : 6
  if (words.includes(word)) return 5
  if (name.some((each) => each.startsWith(word))) return 4
  if (words.some((each) => each.startsWith(word)) || group.some((each) => each.startsWith(word))) return 3
  const others = alike.get(word)
  if (others && name.some((each) => others.has(each))) return 2
  if (others && words.some((each) => others.has(each))) return 1
  return 0
}
/** By its own name or words, and not only by another word for the same. */
export const isCalled = (item: Findable, typed: string) =>
  wordsOf(typed).every((word) => fit(one(word), knownOf(item)) > 2)
const ENOUGH = 6
/** The best first. An empty search finds all, in their own order. `forgives`: tries the nearest word if nothing fits. */
export function search<T extends Findable>(items: readonly T[], typed: string, forgives = true): T[] {
  const wanted = wordsOf(typed).map(one)
  if (wanted.length === 0) return [...items]
  const ranked = (words: readonly string[]) =>
    items
      .flatMap((item) => {
        const fits = words.map((word) => fit(word, knownOf(item)))
        const least = Math.min(...fits)
        return least === 0 ? [] : [{ item, least, sum: fits.reduce((sum, each) => sum + each, 0) }]
      })
      .sort((a, b) => b.sum - a.sum)
      // Where enough is really called that, what is only like it would be in the way.
      .filter(({ least }, _, all) => least > 2 || all.filter((each) => each.least > 2).length < ENOUGH)
      .map(({ item }) => item)
  const found = ranked(wanted)
  if (found.length > 0 || !forgives) return found
  // Nothing at all: perhaps a slip. Each word that nobody knows becomes the nearest one that somebody does.
  const all = new Set([...items.flatMap((item) => Object.values(knownOf(item)).flat()), ...alike.keys()])
  const meant = wanted.map((word) => {
    if (word.length < 4 || all.has(word)) return word
    const most = word.length < 7 ? 1 : 2
    let best = { word, off: most + 1 }
    for (const each of all) {
      const off = slips(word, each, most)
      if (off < best.off) best = { word: each, off }
    }
    return best.word
  })
  return meant.join(' ') === wanted.join(' ') ? [] : ranked(meant)
}
