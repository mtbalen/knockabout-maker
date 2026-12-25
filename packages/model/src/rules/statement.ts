// Yes/no Values are named as statements: spec 04 section 3. The maker finishes "It is true that…", so the name is
// "Supper is over", or "is asleep" on a Thing, where the Copy comes first.

/** Each verb with its opposite. The first one in a name decides. */
const OPPOSITES: Readonly<Record<string, string>> = {
  is: 'is not',
  are: 'are not',
  was: 'was not',
  were: 'were not',
  has: 'does not have',
  have: 'do not have',
  can: 'cannot',
  will: 'will not',
  does: 'does not',
  do: 'do not',
  should: 'should not',
  must: 'must not',
}
const PAST = /(ed|en|wn|gone|done|won|lost|left|met|begun|found|made)$/i
/** 'Supper is over' or 'Supper is not over'. A name with no verb we know reads 'Key: yes' or 'Key: no'. */
export function valueStatement(name: string, yes: boolean): string {
  const words = name.trim().split(/\s+/)
  const at = words.findIndex((word) => Object.hasOwn(OPPOSITES, word.toLowerCase()))
  if (at < 0) return `${name.trim()}: ${yes ? 'yes' : 'no'}`
  if (yes) return words.join(' ')
  // "Door is not locked" has "Door is locked" as its opposite.
  if (words[at + 1]?.toLowerCase() === 'not') return words.toSpliced(at + 1, 1).join(' ')
  const verb = words[at] as string
  // "Crab has a key" and "Crab has escaped" turn round differently.
  const perfect = /^ha(s|ve)$/i.test(verb) && PAST.test(words[at + 1] ?? '')
  const opposite = perfect ? `${verb.toLowerCase()} not` : (OPPOSITES[verb.toLowerCase()] as string)
  const kept =
    verb[0] === verb[0]?.toLowerCase() ? opposite : `${opposite[0]?.toUpperCase()}${opposite.slice(1)}`
  return words.with(at, kept).join(' ')
}
