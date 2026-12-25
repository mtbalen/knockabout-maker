import type { Asset } from '@knockabout/model'
import { describe, expect, test } from 'vitest'
import packExample from '../fixtures/pack.json' with { type: 'json' }
import indexExample from '../fixtures/shelf-index.json' with { type: 'json' }
import { checkContents, readShelfIndex } from './check-shelf.ts'
import { jsonBytes } from './json.ts'
import {
  assetFromShelf,
  authorOf,
  isWebLink,
  licenceAllowed,
  type PackContents,
  type PackListing,
  packPath,
  previewPath,
  removedAssets,
  type ShelfIndex,
  type ShelfItem,
  type Source,
} from './shelf.ts'
import { Refusal } from './words.ts'

const pack = () => structuredClone(packExample) as unknown as PackContents
const list = () => structuredClone(indexExample) as unknown as ShelfIndex
const read = (index: unknown) => readShelfIndex(jsonBytes(index))
const check = (contents: unknown) => checkContents(contents as Record<string, unknown>)
/** The example pack after one change. */
const changed = (change: (pack: PackContents) => void) => {
  const it = pack()
  change(it)
  return check(it)
}
const refusal = (work: () => unknown) => {
  try {
    work()
  } catch (error) {
    return error instanceof Refusal ? error.code : error
  }
  return 'accepted'
}
const [crate, floor, knock, , letters] = pack().items as [
  ShelfItem,
  ShelfItem,
  ShelfItem,
  ShelfItem,
  ShelfItem,
]

describe('the examples', () => {
  test('are accepted whole and unchanged', () => {
    const contents = check(pack())
    expect(contents.leftOut).toEqual([])
    expect(contents.contents).toEqual(pack())
    const index = read(list())
    expect(index).toEqual({ ok: true, index: list(), leftOut: [] })
  })
  test('show the same licence records in the list as in the pack', () => {
    expect(list().packs[0]?.sources).toEqual(pack().sources)
  })
})

describe('a project record made from a Shelf item', () => {
  const [source, , font] = pack().sources as [Source, Source, Source]
  test('carries source, author, licence, hash, item and revision', () => {
    const asset = assetFromShelf(floor, floor.files[0]!, source, 'a_new')
    expect(asset).toEqual({
      id: 'a_new',
      name: 'Flagstone floor',
      kind: 'image',
      file: floor.files[0]!.file,
      bytes: 3120,
      width: 256,
      height: 128,
      author: 'Kay Lousberg',
      sourceUrl: source.sourceUrl,
      licence: 'CC0-1.0',
      origin: 'shelf',
      shelfId: 'floor-flagstone',
      revision: 2,
    } satisfies Asset)
  })
  test("takes the licence text, and the file's own name if it has one", () => {
    const asset = assetFromShelf(letters, { ...letters.files[0]!, name: 'Bold' }, font, 'a_new')
    expect(asset.licenceText).toBe(font.licenceText)
    expect(asset.name).toBe('Bold')
  })
  test('keeps fields that C1 has not invented yet', () => {
    const file = { ...floor.files[0]!, density: 4 }
    expect((assetFromShelf(floor, file, source, 'a_new') as { density?: number }).density).toBe(4)
  })
})

describe('pack.json', () => {
  const lost = (change: (pack: PackContents) => void) => {
    const { contents, leftOut } = changed(change)
    return { lost: 5 - contents.items.length, why: leftOut.join('\n') }
  }
  const item = (it: PackContents, i = 0) => it.items[i] as unknown as Record<string, unknown>

  test('leaves out an item that breaks the licence rules, and keeps the rest', () => {
    // An OFL picture: only fonts may be OFL.
    const seen = lost((it) => {
      it.items[0]!.source = it.sources[2]!.id
    })
    expect(seen.lost).toBe(1)
    expect(seen.why).toMatch(/OFL-1.1 is not allowed for image/)
  })
  test('leaves out an item whose source is missing', () => {
    expect(
      lost((it) => {
        it.items[2]!.source = 'nobody'
      }).why,
    ).toMatch(/source nobody is not in the pack/)
  })
  test('refuses sources without an author, an address or an allowed licence', () => {
    const bad: ((source: Source) => void)[] = [
      (s) => {
        s.author.name = ' '
      },
      (s) => {
        s.sourceUrl = ''
      },
      (s) => {
        s.author.url = 'javascript:alert(1)'
      },
      (s) => {
        s.licence = 'CC-BY-4.0'
      },
      (s) => {
        s.licence = 'OFL-1.1' // without its text
      },
    ]
    for (const change of bad) {
      expect(refusal(() => changed((it) => change(it.sources[0]!)))).toBe('pack-damaged')
    }
  })
  test('refuses two sources with one id', () => {
    expect(refusal(() => changed((it) => it.sources.push(structuredClone(it.sources[0]!))))).toBe(
      'pack-damaged',
    )
  })
  test("lets C1 judge an item's Thing, tileset and files", () => {
    const changes: ((it: PackContents) => void)[] = [
      (it) => {
        ;(item(it).thing as Record<string, unknown>).script = 'x'
      },
      (it) => {
        it.items[0]!.thing!.looks[0]!.facings = [{ frames: [{ image: 'a_gone', x: 0, y: 0, w: 1, h: 1 }] }]
      },
      (it) => {
        it.items[1]!.tileset!.image = 'a_gone'
      },
      (it) => {
        it.items[1]!.files[0]!.width = 5000
      },
      (it) => {
        ;(it.items[1]!.files[0] as unknown as Record<string, unknown>).height = 'tall'
      },
    ]
    for (const change of changes) expect(lost(change).lost).toBe(1)
  })
  test('keeps an item with a trait this version does not know, as a project would', () => {
    const seen = changed((it) => {
      it.items[0]!.thing!.traits = [{ type: 'teleporter' as never, on: true, settings: {} }]
    })
    expect(seen.leftOut).toEqual([])
  })
  test('leaves out a repeated item, one without files, and a Thing or tiles without theirs', () => {
    expect(lost((it) => it.items.push(structuredClone(it.items[0]!))).why).toMatch(/twice/)
    expect(
      lost((it) => {
        it.items[2]!.files = []
      }).lost,
    ).toBe(1)
    expect(lost((it) => delete it.items[0]!.thing).lost).toBe(1)
    expect(lost((it) => delete it.items[1]!.tileset).lost).toBe(1)
    expect(
      lost((it) => {
        it.items[2]!.thing = crate.thing!
      }).lost,
    ).toBe(1)
  })
  test('leaves out a file name that is not a hash and a known type', () => {
    for (const file of ['../crate.png', `assets/${'0'.repeat(64)}.svg`, `assets/${'0'.repeat(63)}.png`]) {
      expect(
        lost((it) => {
          it.items[0]!.files[0]!.file = file
        }).lost,
      ).toBe(1)
    }
  })
  test('keeps fields a newer Knockabout added, and leaves out kinds it does not know', () => {
    const { contents, leftOut } = changed((it) => {
      item(it, 2).mood = 'wooden'
      item(it, 3).kind = 'smell'
      ;(it as unknown as Record<string, unknown>).season = 'winter'
    })
    expect((contents.items[2] as unknown as Record<string, unknown>).mood).toBe('wooden')
    expect((contents as unknown as Record<string, unknown>).season).toBe('winter')
    expect(leftOut.length).toBe(1)
  })
  test('refuses a newer format, and one with none', () => {
    expect(refusal(() => check({ ...pack(), format: 2 }))).toBe('pack-newer')
    expect(refusal(() => check({ ...pack(), format: undefined }))).toBe('pack-damaged')
    expect(refusal(() => check({ ...pack(), format: 0 }))).toBe('pack-damaged')
  })
})

describe('index.json', () => {
  const withPack = (change: (pack: PackListing) => void) => {
    const index = list()
    change(index.packs[0]!)
    const seen = read(index)
    return seen.ok ? seen.index.packs.length : seen.code
  }
  test('leaves out a faulty listing and keeps the other', () => {
    const bad: ((pack: PackListing) => void)[] = [
      (p) => {
        p.sha256 = p.sha256.toUpperCase()
      },
      (p) => {
        p.id = '../other'
      },
      (p) => {
        p.revision = 1.5
      },
      (p) => {
        p.revision = 0
      },
      (p) => {
        p.bytes = 20 * 1024 * 1024 + 1
      },
      (p) => {
        p.preview.sha256 = ''
      },
      (p) => {
        p.sources[0]!.licence = 'custom'
      },
      (p) => {
        p.id = 'harbour' // twice
      },
    ]
    for (const change of bad) expect(withPack(change)).toBe(1)
    expect(
      withPack((p) => {
        p.bytes = 20 * 1024 * 1024
      }),
    ).toBe(2)
  })
  test('leaves out only the item it cannot read', () => {
    const index = list()
    ;(index.packs[0]!.items[0] as unknown as Record<string, unknown>).kind = 'smell'
    const seen = read(index)
    expect(seen.ok && seen.index.packs[0]!.items.length).toBe(4)
    expect(seen.ok && seen.leftOut.length).toBe(1)
  })
  test('refuses what is not a list of packs, with one plain sentence', () => {
    const bad = [
      '',
      'null',
      '[]',
      '{}',
      '{"format":1,"packs":{},"removed":[]}',
      '{"format":1,"packs":[]}',
      '{"format":1,"packs":[],"removed":[],"__proto__":{}}',
      `{"format":1,"packs":[],"removed":[],"x":${'['.repeat(70)}${']'.repeat(70)}}`,
      `{"format":1,"packs":[${'0,'.repeat(10_001)}0],"removed":[]}`,
      `${' '.repeat(5 * 1024 * 1024)}{"format":1,"packs":[],"removed":[]}`,
    ]
    for (const text of bad) {
      const seen = readShelfIndex(new TextEncoder().encode(text))
      expect(seen.ok ? text.slice(0, 80) : seen.message).toBe(
        'The list of packs could not be read. Try again later.',
      )
    }
    const newer = read({ ...list(), format: 2 })
    expect(!newer.ok && newer.code).toBe('pack-newer')
  })
})

test('addresses are worked out, never read', () => {
  expect(packPath(list().packs[0]!)).toBe('rooms-and-dungeons/3/pack.zip')
  expect(previewPath(list().packs[0]!)).toBe('rooms-and-dungeons/3/preview.png')
})
test('licences: CC0 for all, OFL for fonts', () => {
  expect(licenceAllowed('CC0-1.0', { kind: 'image' })).toBe(true)
  expect(licenceAllowed('CC0-1.0', { kind: 'font' })).toBe(true)
  expect(licenceAllowed('OFL-1.1', { kind: 'font' })).toBe(true)
  expect(licenceAllowed('OFL-1.1', { kind: 'sound' })).toBe(false)
  expect(licenceAllowed('CC-BY-4.0', { kind: 'font' })).toBe(false)
})
test('only web addresses may become links', () => {
  for (const good of ['https://kenney.nl', 'http://a.org:80/b?c=d#e', 'HTTPS://A.ORG/x'])
    expect(isWebLink(good)).toBe(true)
  for (const bad of [
    '',
    'kenney.nl',
    'javascript:alert(1)',
    ' https://a.org',
    'https://a.org/"onclick="x',
    'https://a.org\n',
    'https://good.org@bad.org/',
    'data:text/html,x',
    'https://',
  ])
    expect(isWebLink(bad)).toBe(false)
})
test('a project is told which of its files we removed', () => {
  const [removed] = list().removed
  const asset = (sha: string, id: string) =>
    ({
      ...assetFromShelf(knock, knock.files[0]!, pack().sources[1]!, id),
      file: `assets/${sha}.wav`,
    }) as Asset
  const assets = [asset('0'.repeat(64), 'a_one'), asset(removed!.sha256, 'a_two')]
  const found = removedAssets(assets, list().removed)
  expect(found.map((one) => one.asset.id)).toEqual(['a_two'])
  expect(found[0]?.removed.replacement).toBe('floor-flagstone')
})

describe('what the Shelf shows and how a backdrop moves', () => {
  /** The floor as a backdrop, with `more` of its own. */
  const withFloor = (more: Record<string, unknown>) =>
    changed((it) => {
      const { tileset: _, ...rest } = it.items[1]!
      it.items[1] = { ...rest, kind: 'backdrop', ...more } as ShelfItem
    })
  const image = floor.files[0]!.id
  const layers = [
    { image, follows: 0 },
    { image, follows: 0.5 },
  ]
  test('good values are kept', () => {
    const more = { words: ['stone', 'grey'], group: 'Backdrops', from: ['kaykit-dungeon-remastered'] }
    const all = { ...more, backdrop: { colour: '#102030', layers } }
    const { contents, leftOut } = withFloor(all)
    expect(leftOut).toEqual([])
    expect(contents.items[1]).toMatchObject(all)
  })
  test.each([
    ['a colour that is none', { backdrop: { colour: 'red', layers } }, /is not a colour/],
    ['no layers', { backdrop: { colour: '#102030', layers: [] } }, /is empty/],
    ['too many layers', { backdrop: { colour: '#102030', layers: Array(9).fill(layers[0]) } }, /more than 8/],
    [
      'a layer that runs away',
      { backdrop: { colour: '#102030', layers: [{ image, follows: 2 }] } },
      /more than 1/,
    ],
    [
      'a layer that is no number',
      { backdrop: { colour: '#102030', layers: [{ image, follows: '0' }] } },
      /follows/,
    ],
    [
      'a picture of somebody else',
      { backdrop: { colour: '#102030', layers: [{ image: 'a_x', follows: 0 }] } },
      /a_x/,
    ],
    ['a model from nowhere', { from: ['nobody'] }, /nobody/],
    ['words that are no list', { words: 'stone' }, /words/],
    ['very many words', { words: Array(51).fill('x') }, /more than 50/],
    ['an empty group', { group: ' ' }, /group/],
    ['a mood that is no word', { mood: 7 }, /mood/],
  ])('refused, and the rest stays: %s', (_, more, why) => {
    const { contents, leftOut } = withFloor(more)
    expect(contents.items).toHaveLength(4)
    expect(leftOut.join()).toMatch(why)
  })
  test('only a backdrop has layers', () => {
    const { leftOut } = changed((it) => {
      it.items[2] = { ...it.items[2]!, backdrop: { colour: '#102030', layers } }
    })
    expect(leftOut.join()).toMatch(/only a backdrop/)
  })
  test('the makers of the models are named beside the author, each once', () => {
    const [kay, ours] = pack().sources as [Source, Source]
    expect(authorOf(ours)).toBe('Knockabout')
    expect(authorOf(ours, [kay, kay])).toBe('Knockabout, from a model by Kay Lousberg')
    expect(assetFromShelf(crate, crate.files[0]!, ours, 'a_new', [kay]).author).toBe(
      'Knockabout, from a model by Kay Lousberg',
    )
  })
})
