import { describe, expect, it } from 'vitest'
import type { BrowserCopy, FileState, IncomingFile, OpenResult, Store } from './api.ts'
import { browserWords, fileWords, saveWords } from './words.ts'

const clock = (time: number) => `<${time}>`
const MINUTE = 60_000

describe('what the maker is told', () => {
  it('never claims that a browser copy is saved or safe', () => {
    const copies: BrowserCopy[] = [
      { kind: 'inBrowser', at: 5 },
      { kind: 'writing', at: null },
      { kind: 'notStored', since: 7, why: 'full' },
      { kind: 'notStored', since: 7, why: 'unavailable' },
      { kind: 'notStored', since: 7, why: 'openElsewhere' },
    ]
    const said = copies.map((copy) => browserWords(copy, clock))
    for (const words of said)
      expect(words.replace('Save a file now', '')).not.toMatch(/\bsafe|\bsaved?\b|\bkept\b/i)
    expect(said[0]).toBe('Last written to this browser at <5>. The browser may delete it.')
    expect(said[2]).toBe('This browser has no room left. Changes since <7> are not stored. Save a file now.')
    for (const words of said.slice(3))
      expect(words).toContain('Changes since <7> are not stored. Save a file now.')
    expect(new Set(said).size).toBe(5)
  })
  it.each<[FileState['kind'], number, string]>([
    ['none', 0, 'No file yet'],
    ['upToDate', 9 * MINUTE, 'File: up to date'],
    ['behind', 0, 'File: 1 min old'],
    ['behind', 25.9 * MINUTE, 'File: 25 min old'],
    ['behind', 60 * MINUTE, 'File: 1 hour old'],
    ['behind', 23.9 * 60 * MINUTE, 'File: 23 hours old'],
    ['behind', 24 * 60 * MINUTE, 'File: 1 day old'],
    ['behind', 49 * 60 * MINUTE, 'File: 2 days old'],
  ])('a file that is %s after %d ms: %s', (kind, age, words) => {
    const file: FileState = kind === 'none' ? { kind } : { kind, at: 1000, name: 'a.knock', how: 'written' }
    expect(fileWords(file, 1000 + age, clock)).toBe(words)
  })
  it('never calls a download a file that is saved', () => {
    const noon = new Date(2026, 5, 10, 12).getTime()
    const sent = { kind: 'upToDate', at: noon, name: 'a.knock', how: 'sentToDownloads' } as const
    expect(fileWords(sent, noon + 5 * MINUTE, () => '12:00')).toBe('Downloaded 12:00')
    // Yesterday's 12:00 would be taken for today's.
    expect(fileWords(sent, noon + 13 * 60 * MINUTE, () => '12:00')).toBe('Downloaded 1 day ago')
    expect(fileWords(sent, noon + 72 * 60 * MINUTE, () => '12:00')).toBe('Downloaded 3 days ago')
    expect(fileWords({ ...sent, kind: 'behind' }, noon + 72 * 60 * MINUTE, clock)).toBe(
      'Changed since the download',
    )
  })
  it('says why work is not stored', () => {
    expect(browserWords({ kind: 'notStored', since: 7, why: 'unavailable' }, clock)).toBe(
      'This browser is not storing your game. Changes since <7> are not stored. Save a file now.',
    )
    expect(browserWords({ kind: 'notStored', since: 7, why: 'openElsewhere' }, clock)).toBe(
      'This game is now being edited in another tab. Changes since <7> are not stored. Save a file now.',
    )
  })
  it('says a download was sent, not that it arrived', () => {
    expect(saveWords({ kind: 'sentToDownloads', name: 'a.knock' })).toBe('Sent to your downloads as a.knock.')
    expect(saveWords({ kind: 'written', name: 'a.knock' })).toBe('Saved to a.knock.')
    for (const result of [
      { kind: 'cancelled' },
      { kind: 'failed', name: 'a' },
      { kind: 'changedOutside', name: 'a', at: 1 },
    ] as const)
      expect(saveWords(result)).not.toMatch(/saved/i)
  })
})

// Examples of use. The compiler checks them; nothing here runs.
export async function examples(
  store: Store,
  file: IncomingFile,
  ask: () => Promise<'copy' | 'replace' | 'cancel'>,
) {
  const received = await store.receive(file)
  let opened: OpenResult | null = null
  if (received.kind === 'ready') opened = await store.open(received.id)
  if (received.kind === 'differs') {
    const choice = await ask()
    if (choice === 'cancel') return
    const result = await (choice === 'replace' ? received.replaceMine() : received.openAsCopy())
    if (result.ok) opened = await store.open(result.id)
  }
  if (!opened?.ok) return
  const { session, project } = opened
  session.changed({ ...project, title: 'New' })
  const copy = await session.flush()
  if (copy.kind === 'notStored') browserWords(copy, clock)

  // @ts-expect-error A browser copy has no state called saved.
  if (copy.kind === 'saved') return
  // @ts-expect-error The state of the browser copy cannot be shown as the state of the file.
  fileWords(copy, 0, clock)
}
