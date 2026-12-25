// "crab tuches aple": the words that were meant, for when what was typed finds nothing as it stands.

/** Letters to add, drop, change or swap. More than `most`: some larger number. */
export function distance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return Number.POSITIVE_INFINITY
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)]
  for (let i = 1; i <= a.length; i++) {
    const row = rows[i - 1] as number[]
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      let cost = Math.min((row[j] as number) + 1, (next[j - 1] as number) + 1, (row[j - 1] as number) + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        cost = Math.min(cost, (rows[i - 2]?.[j - 2] as number) + 1)
      next.push(cost)
    }
    rows.push(next)
  }
  return rows[a.length]?.[b.length] as number
}

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
/** Keys side by side, and letters that sound the same: "stsr", "krab". */
const alike = (a = '', b = ''): boolean =>
  KEY_ROWS.some((row) => row.includes(a + b) || row.includes(b + a)) || /^(?:ck|kc|sz|zs|cs|sc)$/.test(a + b)

/** How many letters one has that the other has not, both ways together. */
function lettersApart(a: string, b: string): number {
  const left = [...b]
  let more = 0
  for (const letter of a) {
    const at = left.indexOf(letter)
    if (at < 0) more++
    else left.splice(at, 1)
  }
  return more + left.length
}
const lettersOf = (word: string) => [...new Set(word)].sort().join()
const isVowel = (letter = '') => /^[aeiouy]$/.test(letter)

/** How far a word is from the one that may be meant. Null: too far. Short words are easily another word altogether. */
export function slip(typed: string, meant: string): number | null {
  const most = meant.length >= 6 ? 2 : 1
  if (typed.length < 3 || meant.length < 3 || typed === meant) return null
  const far = distance(typed, meant, most)
  if (far > most) return null
  // Two wrong letters in a word of six or seven make another word: "raining" is not "running". Unless one is only
  // missing, doubled or in another place.
  if (far === 2 && meant.length < 8 && lettersApart(typed, meant) > 2) return null
  const at = [...meant].findIndex((letter, i) => typed[i] !== letter)
  const isSwap =
    far === 1 && typed.length === meant.length && [...typed].sort().join() === [...meant].sort().join()
  if (isSwap) return 1
  if (meant.length < 4) return null
  // "aplle": the wrong letter is written twice.
  if (far === 1 && lettersOf(typed) === lettersOf(meant)) return 1
  // "Ball" is no way to write "Bell", nor "Store" to write "Score".
  // Nor is "snowing" a way to write "showing".
  if (far === 1 && meant.length <= 7 && typed.length === meant.length)
    return alike(typed[at], meant[at]) || (meant.length >= 5 && isVowel(typed[at]) && isVowel(meant[at]))
      ? 1
      : null
  // A first letter is seldom wrong.
  return typed[0] === meant[0] || alike(typed[0], meant[0]) ? far : null
}

/** The word as it sounds: "clik", "bak" and "wizz" are click, back and whizz. */
export const soundOf = (word: string): string =>
  word
    .replace(/^wh/, 'w')
    .replaceAll('ph', 'f')
    .replace(/c(?![eiyh])/g, 'k')
    .replace(/(.)\1+/g, '$1')
const ORDER = ['first', 'second', 'third', 'fourth', 'fifth']
/** "Second", "secnd": 2. Null: it says no place in a row. */
export function placeOf(word: string): number | null {
  if (/^sec(?:s|onds)$/.test(word)) return null
  const at = ORDER.findIndex((each) => each === word || slip(word, each) !== null)
  return at < 0 ? null : at + 1
}

export interface Vocabulary {
  /** What the maker has named. */
  names: ReadonlySet<string>
  /** What the search understands. */
  words: ReadonlySet<string>
}
/** After these comes what somebody says or reads, which is spelled as they like it. */
const OWN_WORDS = /^(?:says?|saying|shouts?|writes?|reads?|asks?|called|named)$/
const HOW_MANY = 12

const isKnown = ({ names, words }: Vocabulary, word: string): boolean =>
  names.has(word) ||
  words.has(word) ||
  (word.length > 3 && word.endsWith('s') && isKnown({ names, words }, word.slice(0, -1)))
/** Words that neither the game nor the search has. */
export const strangeWords = (typed: string, vocabulary: Vocabulary): string[] =>
  (typed.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (word) => /^\p{L}{3,}$/u.test(word) && !isKnown(vocabulary, word),
  )
/** What may be meant by the words, the likeliest first. Never what was typed. */
export function mendings(typed: string, vocabulary: Vocabulary): string[] {
  const { names, words } = vocabulary
  const pieces = typed.split(/("[^"]*"?|[\p{L}\p{N}]+)/u)
  let ways: { text: string; cost: number }[] = [{ text: '', cost: 0 }]
  let isOwn = false
  for (const piece of pieces) {
    const word = piece.toLowerCase()
    const add = (text: string, cost: number) =>
      ways.map((way) => ({ text: way.text + text, cost: way.cost + cost }))
    if (isOwn || !/^\p{L}{3,}$/u.test(word) || isKnown(vocabulary, word)) {
      if (OWN_WORDS.test(word)) isOwn = true
      ways = add(piece, 0)
      continue
    }
    const near = [...new Set([...names, ...words])]
      .flatMap((meant) => {
        const far = slip(word, meant)
        // The maker's own names come before words that are as near.
        return far === null
          ? []
          : [
              {
                meant,
                far:
                  far -
                  (names.has(meant) ? 0.5 : 0) +
                  (word[0] === meant[0] ? 0 : 0.2) +
                  lengthsApart(word, meant),
              },
            ]
      })
      .sort((a, b) => a.far - b.far)
      .slice(0, 3)
    isOwn = near[0] !== undefined && OWN_WORDS.test(near[0].meant)
    // It may also be the beginning of a word, or a name that is new.
    ways = [...near.flatMap(({ meant, far }) => add(meant, far)), ...add(piece, 3)]
      .sort((a, b) => a.cost - b.cost)
      .slice(0, HOW_MANY)
  }
  return ways.map(({ text }) => text).filter((text) => text !== typed)
}
const lengthsApart = (a: string, b: string) => Math.abs(a.length - b.length) / 100
