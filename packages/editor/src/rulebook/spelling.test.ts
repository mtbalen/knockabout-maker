import { describe, expect, it } from 'vitest'
import { mendings, slip, strangeWords } from './spelling.ts'

describe('how far a word is from another', () => {
  it.each([
    ...[
      ['tuches', 'touches', 1],
      ['remov', 'remove', 1],
      ['aple', 'apple', 1],
      ['tuchs', 'touches', 2],
    ],
    // Letters swapped, also in short words, and at the beginning.
    ...[
      ['crba', 'crab', 1],
      ['cta', 'cat', 1],
      ['rcab', 'crab', 1],
    ],
    // Keys side by side, letters that sound alike, and vowels in longer words.
    ...[
      ['aplle', 'apple', 1],
      ['stsr', 'star', 1],
      ['krab', 'crab', 1],
      ['appla', 'apple', 1],
    ],
  ] as [string, string, number][])('%s may be %s', (typed, meant, far) =>
    expect(slip(typed, meant)).toBe(far),
  )
  it.each([
    ...[
      ['ball', 'bell'],
      ['wall', 'ball'],
      ['store', 'score'],
      ['cat', 'car'],
      ['at', 'cat'],
      ['star', 'star'],
    ],
    ...[
      ['tuch', 'touches'],
      ['bouncy', 'touches'],
      ['ouch', 'touch'],
    ],
  ] as [string, string][])('%s is not %s', (typed, meant) => expect(slip(typed, meant)).toBeNull())
})

describe('what may be meant', () => {
  const vocabulary = {
    names: new Set(['crab', 'apple', 'scope']),
    words: new Set(['touches', 'remove', 'says', 'score', 'the', 'timer', 'called']),
  }
  const [first] = [(typed: string) => mendings(typed, vocabulary)[0]]
  it('every word that is strange, and no other', () => {
    expect(first('Crab tuches aple')).toBe('Crab touches apple')
    expect(first('remov  the aple!')).toBe('remove  the apple!')
    expect(mendings('crab touches apples', vocabulary)).toEqual([])
    expect(mendings('xyzzy 12 at', vocabulary)).toEqual([])
    expect(strangeWords('Crabs tuches aple 12', vocabulary)).toEqual(['tuches', 'aple'])
  })
  it('names of the game come first where two are as near', () => {
    expect(first('scoe')).toBe('scope')
    expect(mendings('stari', { names: new Set(['star']), words: new Set(['stare']) })).toEqual([
      'star',
      'stare',
    ])
  })
  it('what somebody says stays as it is', () => {
    expect(first('crba says aple tuches')).toBe('crab says aple tuches')
    expect(first('crab sasy aple')).toBe('crab says aple')
    expect(first('crba “aple” "aple"')).toBe('crab “apple” "aple"')
    expect(first('tmier called aple')).toBe('timer called aple')
  })
  it('is quick for a long text of strange words', () => {
    expect(mendings('aplle '.repeat(200), vocabulary).length).toBeLessThanOrEqual(12)
  })
})
