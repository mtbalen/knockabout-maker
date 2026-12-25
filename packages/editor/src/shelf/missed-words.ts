// Words that somebody searched for and that found nothing, for whoever wants to tell us what the library lacks. They stay
// in this browser and are sent nowhere.

const KEY = 'knockabout-shelf-missed'
const MOST = 60
export function missedWords(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(kept) ? kept.map(String).slice(0, MOST) : []
  } catch {
    return []
  }
}
export const putWords = (words: readonly string[]) => {
  try {
    if (words.length === 0) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(words.slice(0, MOST)))
  } catch {
    // Then nothing is remembered.
  }
}
/** "pist" and then "pistol": only the longer one was meant. */
export const withWord = (words: readonly string[], typed: string): string[] => {
  const word = typed.trim().toLowerCase().slice(0, 40)
  if (word.length < 3) return [...words]
  return [word, ...words.filter((each) => !word.startsWith(each))]
}
