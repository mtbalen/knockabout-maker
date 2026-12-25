import { describe, expect, it } from 'vitest'
import { makeMoments } from './moments.ts'

/** A browser's storage with room for so many letters. */
function shelf(room = Number.POSITIVE_INFINITY) {
  const held = new Map<string, string>()
  return {
    held,
    get length() {
      return held.size
    },
    key: (i: number) => [...held.keys()][i] ?? null,
    getItem: (key: string) => held.get(key) ?? null,
    removeItem: (key: string) => void held.delete(key),
    setItem(key: string, text: string) {
      const others = [...held].filter(([each]) => each !== key)
      if (others.reduce((sum, [, each]) => sum + each.length, text.length) > room) throw new Error('Full.')
      held.set(key, text)
    },
  }
}
const at = (when: number, more = '') => `{"at":${when},"x":"${more}"}`

describe('where somebody stopped in the games of Home', () => {
  it('is kept for each game, and forgotten when the game says so', () => {
    const moments = makeMoments(() => shelf())
    expect(moments.read('p_a')).toBeNull()
    const store = shelf()
    const kept = makeMoments(() => store)
    kept.write('p_a', at(1))
    kept.write('p_b', at(2))
    expect([kept.read('p_a'), kept.read('p_b')]).toEqual([at(1), at(2)])
    kept.write('p_a', null)
    expect([kept.read('p_a'), kept.read('p_b')]).toEqual([null, at(2)])
  })
  it('stays for the four newest, and nothing else in the browser is touched', () => {
    const store = shelf()
    store.setItem('knockabout-settings', '{"at":0}')
    const kept = makeMoments(() => store)
    for (const [id, when] of [
      ['a', 5],
      ['b', 1],
      ['c', 4],
      ['d', 3],
      ['e', 6],
    ] as const)
      kept.write(id, at(when))
    expect(['a', 'b', 'c', 'd', 'e'].filter((id) => kept.read(id))).toEqual(['a', 'c', 'd', 'e'])
    expect(store.getItem('knockabout-settings')).toBe('{"at":0}')
  })
  it('makes room by letting the oldest go, and keeps nothing that would be out of date', () => {
    const store = shelf(100)
    const kept = makeMoments(() => store)
    kept.write('old', at(1, 'o'.repeat(20)))
    kept.write('mid', at(2, 'm'.repeat(20)))
    kept.write('new', at(3, 'n'.repeat(40)))
    expect([kept.read('old'), kept.read('mid') !== null, kept.read('new') !== null]).toEqual([
      null,
      true,
      true,
    ])
    kept.write('new', at(4, 'n'.repeat(200)))
    expect(kept.read('new')).toBeNull()
  })
  it('is no trouble where a browser refuses', () => {
    const kept = makeMoments(() => {
      throw new Error('No.')
    })
    kept.write('a', at(1))
    kept.write('a', null)
    expect(kept.read('a')).toBeNull()
  })
})
