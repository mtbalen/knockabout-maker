import type { Asset, ProjectDoc } from '@knockabout/model'
import { expect, test } from 'vitest'
import { creditsOf, creditsText, isUnstated } from './credits.ts'

const asset = (more: Partial<Asset>): Asset => ({
  ...{ id: 'a_1', name: 'Moth', kind: 'image', file: 'assets/1.png', bytes: 1, author: 'Ada' },
  ...{ sourceUrl: '', licence: 'CC0-1.0', origin: 'import' },
  ...more,
})
const project = (...assets: Asset[]) => ({ title: 'Supper', author: 'Sam', assets }) as unknown as ProjectDoc
const program = { title: 'pixi.js', text: 'MIT' }

test('files are grouped by who made them, with licence and link', () => {
  const bell = { licence: 'CC-BY-4.0', sourceUrl: 'https://example.org/bell' }
  const { maker, people } = creditsOf(
    project(asset({}), asset({ name: 'Bell', author: 'Bea', ...bell }), asset({ name: 'Lamp' }), asset({})),
  )
  expect(maker).toBe('Sam')
  const free = 'https://creativecommons.org/publicdomain/zero/1.0/'
  const by = 'https://creativecommons.org/licenses/by/4.0/'
  const [one, two] = [{ licence: 'CC0, free for any use', licenceLink: free, link: '' }, bell.sourceUrl]
  expect(people).toEqual([
    { name: 'Ada', credits: [{ names: ['Moth', 'Lamp'], ...one }] },
    { name: 'Bea', credits: [{ names: ['Bell'], licence: 'CC BY 4.0', licenceLink: by, link: two }] },
  ])
})
test('only CC0 can be left out', () => {
  const all = ['CC0-1.0', 'CC-BY-4.0', 'OFL-1.1', 'custom', 'constructor'].map((licence) =>
    asset({ name: licence, licence, licenceText: licence === 'custom' ? 'Bought' : '' }),
  )
  const { people } = creditsOf(project(...all), { hideFree: true })
  const [person] = people
  expect(person?.credits.map(({ names }) => names[0])).toEqual([
    'CC-BY-4.0',
    'OFL-1.1',
    'custom',
    'constructor',
  ])
  const words = ['CC BY 4.0', 'SIL Open Font License 1.1', 'Bought', 'constructor']
  expect(person?.credits.map(({ licence }) => licence)).toEqual(words)
})
test('the text of a licence travels with its file, once, also if the line is hidden', () => {
  const font = asset({ kind: 'font', licence: 'OFL-1.1', licenceText: 'Copyright Ada. OFL.' })
  const { notices, programs } = creditsOf(project(font, font, asset({ licenceText: 'A dedication.' })), {
    ...{ hideFree: true, programs: [program] },
  })
  expect(notices.map(({ text }) => text)).toEqual(['Copyright Ada. OFL.', 'A dedication.'])
  expect(programs).toEqual([program])
})
test('an address that is no web page is no link', () => {
  for (const sourceUrl of ['javascript:alert(1)', 'data:text/html,x', 'file:///Users/ada/moth.png', '//x'])
    expect(creditsOf(project(asset({ sourceUrl }))).people[0]?.credits[0]?.link).toBe('')
})
test('files nobody has spoken for are told apart', () => {
  expect(isUnstated(asset({ licence: 'custom', licenceText: 'Not stated' }))).toBe(true)
  expect(isUnstated(asset({ licence: 'custom' }))).toBe(true)
  expect(isUnstated(asset({ licence: 'custom', licenceText: 'Bought' }))).toBe(false)
  expect(isUnstated(asset({}))).toBe(false)
})
test('the plain text', () => {
  const link = { licence: 'CC-BY-4.0', sourceUrl: 'https://example.org/moth' }
  const credits = creditsOf(project(asset({ name: 'Mo\nth', author: '', ...link })), { programs: [program] })
  expect(creditsText(credits)).toBe(
    [
      ...['Supper', 'Made by Sam', 'Made with Knockabout', '', 'Maker not stated', '  Mo th', '  CC BY 4.0'],
      ...['  https://creativecommons.org/licenses/by/4.0/', '  https://example.org/moth', ''],
      ...['---- pixi.js ----', '', 'MIT', ''],
    ].join('\n'),
  )
})
