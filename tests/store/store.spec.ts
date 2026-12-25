import { type BrowserContext, expect, type Page, test } from '@playwright/test'

/** A new tab on the same browser storage. */
async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.goto('/')
  await page.waitForFunction(() => 't' in window)
  return page
}
/** The tab dies without a word, as in a crash. */
async function crash(page: Page) {
  await page.evaluate(() => {
    window.t.kit.dying = true
  })
  await page.close()
}
let page: Page
test.beforeEach(async ({ context }) => {
  page = await tab(context)
})
const create = (on = page) => on.evaluate(() => window.t.create())
const open = (id: string, on = page, editHere = false) =>
  on.evaluate(([project, here]) => window.t.open(project, here), [id, editHere] as const)

test.describe('autosave', () => {
  test('a change reaches the browser half a second later, and says so in turn', async () => {
    const id = await create()
    expect(await page.evaluate(() => window.t.state().browser.kind)).toBe('inBrowser')
    const seen = await page.evaluate(async (id) => {
      const { t } = window
      const kinds = new Set<string>()
      t.session().subscribe(() => kinds.add(t.state().browser.kind))
      t.title('New')
      t.pass(499)
      const early = await t.stored(id)
      t.pass(1)
      await t.until(({ browser }) => browser.kind === 'inBrowser')
      return { early, kinds: [...kinds], stored: await t.stored(id) }
    }, id)
    expect(seen).toEqual({ early: ['Tide'], kinds: ['writing', 'inBrowser'], stored: ['New', 'Tide'] })
  })
  test('it does so by itself on the real clock', async () => {
    const id = await create()
    await page.evaluate(() => {
      window.t.goLive()
      window.t.title('New')
      return window.t.until(({ browser }) => browser.kind === 'inBrowser')
    })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['New', 'Tide'])
  })
  test('flush writes at once, for Play, and the two slots take turns', async () => {
    const id = await create()
    const stored = await page.evaluate(async (id) => {
      const out = []
      for (const title of ['A', 'B', 'C']) {
        window.t.title(title)
        const copy = await window.t.session().flush()
        out.push([copy.kind, ...(await window.t.stored(id))])
      }
      return out
    }, id)
    expect(stored).toEqual([
      ['inBrowser', 'A', 'Tide'],
      ['inBrowser', 'B', 'A'],
      ['inBrowser', 'C', 'B'],
    ])
  })
  test('a project comes back exactly, with how the bench was left', async () => {
    const id = await create()
    const same = await page.evaluate(async (id) => {
      const { t } = window
      const { opened } = t
      if (!opened?.ok) return
      const project = { ...opened.project, title: 'Ünï "quoted" 🦀 </script>' }
      opened.session.changed(project)
      await opened.session.remember({ thingsOpen: true, zoom: 2 })
      await opened.session.close()
      const again = await t.store.open(id)
      return again.ok && [JSON.stringify(again.project) === JSON.stringify(project), again.remembered]
    }, id)
    expect(same).toEqual([true, { thingsOpen: true, zoom: 2 }])
  })
  test('notes about the bench and edits at the same moment do not trip over each other', async () => {
    const id = await create()
    const seen = await page.evaluate(async (id) => {
      const { t } = window
      t.goLive()
      for (let i = 0; i < 60; i++) {
        t.title(`${i}`)
        void t.session().remember({ i })
        if (i % 3 === 0) void t.session().flush()
        if (i % 3 === 1) await t.sleep(i % 7)
        if (i % 3 === 2) await t.session().setPicture(t.bytes(i))
      }
      await t.session().flush()
      await t.session().close()
      const again = await t.store.open(id)
      return [again.ok && again.project.title, again.ok && again.remembered, await t.versionTitles()]
    }, id)
    expect(seen).toEqual(['59', { i: 59 }, []])
  })
  test('an added file is the bytes as they were', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      await t.create()
      const bytes = t.bytes(1, 2)
      const sha = await t.session().addAsset(bytes)
      bytes.fill(9)
      return [...((await t.session().asset(sha)) ?? [])]
    })
    expect(seen).toEqual([1, 2])
  })
  test('with its key a file is there at once, and written with the document if it was not before', async () => {
    const id = await create()
    const seen = await page.evaluate(async () => {
      const { t } = window
      const { opened } = t
      if (!opened?.ok) throw new Error()
      const bytes = t.bytes(4, 5, 6)
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      const key = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
      // Its own writing fails, so only the document can bring it.
      t.kit.failing = 'QuotaExceededError'
      const adding = opened.session.addAsset(bytes, key)
      opened.project = t.using(opened.project, key)
      const now = (await opened.session.assets(opened.project)).missing
      const same = (await adding) === key
      t.kit.failing = null
      t.title('With a file')
      await opened.session.flush()
      return { now, same, key }
    })
    expect(seen).toMatchObject({ now: [], same: true })
    await page.reload()
    await page.waitForFunction(() => 't' in window)
    expect(await open(id)).toMatchObject({ title: 'With a file', state: { missing: [] } })
    expect(
      await page.evaluate(async (key) => [...((await window.t.session().asset(key)) ?? [])], seen.key),
    ).toEqual([4, 5, 6])
  })
  test('a new project gets a new id and leaves the original alone', async () => {
    const ids = await page.evaluate(async () => {
      const original = Object.freeze(window.t.project())
      const made = [await window.t.store.create(original), await window.t.store.create(original)]
      return [original.id, ...made.map(({ project }) => project.id)]
    })
    expect(new Set(ids).size).toBe(3)
  })
})

test.describe('leaving and coming back', () => {
  for (const way of ['reload', 'close', 'leave'] as const)
    test(`${way}: work from the last moment is there, and nothing is called a crash`, async ({ context }) => {
      const id = await create()
      await page.evaluate(async () => {
        window.t.title('First')
        await window.t.session().flush()
      })
      await page.evaluate(() => window.t.title('Last moment'))
      if (way === 'reload') await page.reload()
      if (way === 'leave') {
        await page.goto('about:blank')
        await page.goto('/')
      }
      if (way === 'close') {
        const closed = page.waitForEvent('close')
        await page.close({ runBeforeUnload: true })
        await closed
        page = await tab(context)
      }
      await page.waitForFunction(() => 't' in window)
      const home = await page.evaluate(() => window.t.store.projects())
      expect(home?.map(({ title }) => title)).toEqual(['Last moment'])
      const result = await open(id)
      expect(result).toMatchObject({ ok: true, title: 'Last moment', recovery: null })
      expect(result.state).toMatchObject({ mode: 'editing', browser: { kind: 'inBrowser' } })
      // And it can go on being edited.
      await page.evaluate(async () => {
        window.t.title('Onward')
        await window.t.session().flush()
      })
      expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Onward', 'Last moment'])
    })
  test('a picture added at the last moment comes too, with its bytes', async () => {
    const id = await create()
    const sha = await page.evaluate(async () => {
      const { t } = window
      const { opened } = t
      if (!opened?.ok) throw new Error()
      const sha = await opened.session.addAsset(t.bytes(1, 2, 3))
      opened.project = t.using(opened.project, sha)
      t.title('Last moment')
      return sha
    })
    // WebKit drops every database write made during this.
    await page.goto('about:blank')
    await page.goto('/')
    await page.waitForFunction(() => 't' in window)
    expect(await open(id)).toMatchObject({ title: 'Last moment', recovery: null, state: { missing: [] } })
    expect(
      await page.evaluate(async (sha) => [...((await window.t.session().asset(sha)) ?? [])], sha),
    ).toEqual([1, 2, 3])
  })
  for (const [what, size, title, bytes, recovery] of [
    ['a file that fits', 300_000, 'Last moment', 300_000, null],
    // Then the maker is told that something is missing.
    ['a file that is too large', 900_000, 'Before', 0, { why: 'closedUnexpectedly' }],
  ] as const)
    test(`${what} is not lost with the database, or its document is not half there`, async () => {
      const id = await create()
      const sha = await page.evaluate(async (size) => {
        const { t } = window
        t.title('Before')
        await t.session().flush()
        // From here on the browser finishes nothing that is written to the database.
        IDBDatabase.prototype.transaction = () => {
          throw new DOMException('The page is going', 'AbortError')
        }
        const { opened } = t
        if (!opened?.ok) throw new Error()
        const sha = await opened.session.addAsset(Uint8Array.from({ length: size }, (_, i) => (i * 7) & 255))
        opened.project = t.using(opened.project, sha)
        t.title('Last moment')
        return sha
      }, size)
      await page.reload()
      await page.waitForFunction(() => 't' in window)
      expect(await open(id)).toMatchObject({ title, recovery, state: { missing: [] } })
      const seen = await page.evaluate(async (sha) => {
        const bytes = (await window.t.session().asset(sha)) ?? new Uint8Array()
        return { length: bytes.length, same: bytes.every((byte, i) => byte === ((i * 7) & 255)) }
      }, sha)
      expect(seen).toEqual({ length: bytes, same: true })
      // In the database now, and the note is gone with the next writing.
      await page.evaluate(async () => {
        window.t.title('Onward')
        await window.t.session().flush()
      })
      expect(await page.evaluate(() => Object.keys(localStorage).length)).toBe(0)
    })
  test('with nothing waiting, it is not called a crash either', async () => {
    const id = await create()
    await page.reload()
    await page.waitForFunction(() => 't' in window)
    expect(await open(id)).toMatchObject({ ok: true, title: 'Tide', recovery: null })
  })
  test('after a crash the newest written work is there, and the maker is told how new it is', async ({
    context,
  }) => {
    const id = await create()
    const at = await page.evaluate(async () => {
      window.t.title('Written')
      const copy = await window.t.session().flush()
      window.t.title('Too late')
      return copy.kind === 'inBrowser' && copy.at
    })
    await crash(page)
    page = await tab(context)
    expect(await open(id)).toMatchObject({
      ok: true,
      title: 'Written',
      recovery: { why: 'closedUnexpectedly', upTo: at },
    })
    // Only once.
    await page.evaluate(() => window.t.session().close())
    expect(await open(id)).toMatchObject({ recovery: null })
  })
  test('last words from a page that stayed after all are not mistaken for the newest', async ({
    context,
  }) => {
    const id = await create()
    await page.evaluate(async () => {
      window.t.title('Stayed')
      // The maker chose to stay when the browser asked.
      window.dispatchEvent(new Event('beforeunload'))
      window.t.title('Newest')
      await window.t.session().flush()
    })
    const left = () =>
      page.evaluate(async () => [
        (await window.t.all('documents')).filter(({ slot }) => slot === 'leaving').length,
        Object.keys(localStorage).length,
      ])
    expect(await left()).toEqual([0, 0])
    // Nor does it hide a crash that comes later.
    await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeunload'))
      window.t.title('Onward')
    })
    expect(await left()).toEqual([1, 1])
    await page.evaluate(() => window.t.session().flush())
    await crash(page)
    page = await tab(context)
    expect(await open(id)).toMatchObject({ title: 'Onward', recovery: { why: 'closedUnexpectedly' } })
    await page.evaluate(() => window.t.session().close())
    expect(await left()).toEqual([0, 0])
  })
  test('last words said during a write are newer than what is being written', async ({ context }) => {
    const id = await create()
    await page.evaluate(async () => {
      const { t } = window
      t.title('One')
      await t.session().flush()
      t.title('Two')
      // The moment the write of "Two" has begun, the page goes.
      const real = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (...args) {
        IDBDatabase.prototype.transaction = real
        queueMicrotask(() => {
          t.title('Three')
          window.dispatchEvent(new Event('beforeunload'))
        })
        return real.apply(this, args)
      }
      await t.session().flush()
    })
    await crash(page)
    page = await tab(context)
    // The second time it is found by its number alone.
    for (const _ of [1, 2]) {
      expect(await open(id)).toMatchObject({ title: 'Three' })
      await page.evaluate(() => window.t.session().close())
    }
  })
  test('a page that is going does not start an ordinary write, unless it comes back', async () => {
    await create()
    const left = await page.evaluate(async () => {
      const { t } = window
      const count = async () => (await t.all('documents')).filter(({ slot }) => slot === 'leaving').length
      t.title('Going')
      window.dispatchEvent(new Event('pagehide'))
      document.dispatchEvent(new Event('visibilitychange'))
      // A write started above would be ahead of this reading, however slow the computer.
      const going = await count()
      window.dispatchEvent(new Event('pageshow'))
      document.dispatchEvent(new Event('visibilitychange'))
      await t.until(({ browser }) => browser.kind === 'inBrowser')
      return [going, await count()]
    })
    expect(left).toEqual([1, 0])
  })
  test('last words stay the newest at every later opening', async () => {
    const id = await create()
    await page.evaluate(async () => {
      for (const title of ['First', 'Second']) {
        window.t.title(title)
        await window.t.session().flush()
      }
      window.t.title('Last')
    })
    await page.reload()
    await page.waitForFunction(() => 't' in window)
    for (let i = 0; i < 3; i++) {
      expect(await open(id)).toMatchObject({ title: 'Last', recovery: null })
      await page.evaluate(() => window.t.session().close())
    }
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Last', 'Second'])
  })
  for (const [when, title] of [
    [1, 'Noted'],
    [-1, 'Stored'],
  ] as const)
    test(`of last words in both places the later count: ${title}`, async ({ browserName }) => {
      test.skip(browserName === 'webkit', 'WebKit may keep only one of them')
      const id = await create()
      // Pictures that are in the browser already do not stop the note.
      await page.evaluate(async () => {
        window.t.kit.failing = 'QuotaExceededError'
        await window.t.session().addAsset(window.t.bytes(1))
        window.t.kit.failing = null
        window.t.title('First')
        await window.t.session().flush()
        window.t.title('Stored')
      })
      await page.reload()
      await page.waitForFunction(() => 't' in window)
      await page.evaluate((when) => {
        const [key = ''] = Object.keys(localStorage)
        const note = JSON.parse(localStorage.getItem(key) ?? '') as { at: number; text: string }
        note.text = note.text.replace('Stored', 'Noted')
        note.at += when
        localStorage.setItem(key, JSON.stringify(note))
      }, when)
      expect(await open(id)).toMatchObject({ title })
    })
  test('hiding the page writes at once', async () => {
    const id = await create()
    // The clock stands still, so nothing but this can write it.
    await page.evaluate(async () => {
      window.t.title('Hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      await window.t.until(({ browser }) => browser.kind === 'inBrowser')
    })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Hidden', 'Tide'])
  })
  test('last words from a tab that no longer owns the project become a version', async ({ context }) => {
    const id = await create()
    await page.evaluate(() => window.t.title('Old tab'))
    // As if the lock had been taken while this tab was frozen.
    await page.evaluate(
      (id) =>
        window.t.meddle('projects', (projects) => {
          const request = projects.get(id)
          request.onsuccess = () => projects.put({ ...request.result, owner: 'p_someone' })
        }),
      id,
    )
    await page.reload()
    page = await tab(context)
    const listed = await page.evaluate(async () =>
      (await window.t.store.projects())?.map(({ title }) => title),
    )
    expect(listed).toEqual(['Tide'])
    expect(await open(id)).toMatchObject({ title: 'Tide' })
    expect(await page.evaluate(() => window.t.versionTitles())).toEqual([['otherTab', null, 'Old tab']])
  })
})

test.describe('damage', () => {
  /** Titles: slots hold B then A; a named version holds V. */
  async function make() {
    const id = await create()
    await page.evaluate(async () => {
      const { t } = window
      t.title('V')
      await t.session().keepVersion('mine')
      for (const title of ['A', 'B']) {
        t.title(title)
        await t.session().flush()
      }
      await t.session().close()
    })
    return id
  }
  const spoil = (count: number, text = '{"broken') =>
    page.evaluate(
      async ([count, text]) => {
        const slots = await window.t.all<{ revision: number }>('documents')
        slots.sort((a, b) => b.revision - a.revision)
        await window.t.meddle('documents', (documents) => {
          for (const slot of slots.slice(0, count)) documents.put({ ...slot, text })
        })
      },
      [count, text] as const,
    )

  test('the older copy opens, and is not the next to be written over', async () => {
    const id = await make()
    await spoil(1)
    const result = await open(id)
    expect(result).toMatchObject({ ok: true, title: 'A', recovery: { why: 'damaged' } })
    expect(result.recovery?.upTo).toBeGreaterThan(0)
    await page.evaluate(async () => {
      window.t.title('C')
      await window.t.session().flush()
    })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['C', 'A'])
  })
  test('then the newest version that can be read', async () => {
    const id = await make()
    await spoil(2)
    expect(await open(id)).toMatchObject({ ok: true, title: 'V', recovery: { why: 'damaged' } })
    await page.evaluate(async () => {
      window.t.title('C')
      await window.t.session().close()
    })
    expect(await open(id)).toMatchObject({ ok: true, title: 'C', recovery: null })
  })
  test('if nothing can be read it says so, changes nothing, and lets go', async () => {
    const id = await make()
    await spoil(2)
    await page.evaluate(() => window.t.meddle('versions', (versions) => versions.clear()))
    const before = await page.evaluate(() => window.t.all('documents'))
    for (let i = 0; i < 2; i++) expect(await open(id)).toEqual({ ok: false, why: 'damaged' })
    expect(await page.evaluate(() => window.t.all('documents'))).toEqual(before)
    expect(await page.evaluate((id) => window.t.store.remove(id), id)).toBe('removed')
  })
  test('a project from a newer Knockabout is refused, not replaced by an older copy', async () => {
    const id = await make()
    await spoil(1, '{"format":2}')
    const before = await page.evaluate(() => window.t.all('documents'))
    expect(await open(id)).toEqual({ ok: false, why: 'newerFormat' })
    expect(await page.evaluate(() => window.t.all('documents'))).toEqual(before)
  })
  test('a project that is not here says so', async () => {
    expect(await open('p_none')).toEqual({ ok: false, why: 'notHere' })
  })
  test('before an update the original is kept', async () => {
    const id = await make()
    const seen = await page.evaluate(async (id) => {
      const later = window.t.later()
      const result = await later.open(id)
      if (!result.ok) return
      const versions = await window.t.versionTitles(result.session)
      const kept = await window.t.all<{ why: string; text: string }>('versions')
      await result.session.close()
      return [
        result.project.author,
        versions,
        kept.filter(({ why }) => why === 'beforeUpdate').map(({ text }) => JSON.parse(text).author),
      ]
    }, id)
    expect(seen).toEqual([
      'updated',
      [
        ['beforeUpdate', null, 'B'],
        ['named', 'mine', 'V'],
      ],
      [''],
    ])
  })
})

test.describe('two tabs', () => {
  test('the second only reads, until it asks; then the first writes and lets go', async ({ context }) => {
    const id = await create()
    const second = await tab(context)
    expect(await open(id, second)).toMatchObject({
      title: 'Tide',
      recovery: null,
      state: { mode: 'readOnly' },
    })
    await second.evaluate(() => window.t.title('Ignored'))
    expect(await second.evaluate(() => window.t.session().flush())).toMatchObject({ kind: 'inBrowser' })
    await page.evaluate(() => window.t.title('Last words'))

    // The second tab's clock stands still, so it cannot run out of patience: the first must let go.
    expect(await open(id, second, true)).toMatchObject({
      title: 'Last words',
      recovery: null,
      state: { mode: 'editing' },
    })
    expect(await page.evaluate(() => window.t.state())).toMatchObject({
      mode: 'readOnly',
      browser: { kind: 'inBrowser' },
    })
    await page.evaluate(() => window.t.title('Too late'))
    await second.evaluate(async () => {
      window.t.title('Mine now')
      await window.t.session().close()
    })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Mine now', 'Last words'])
    expect(await open(id)).toMatchObject({ title: 'Mine now', state: { mode: 'editing' } })
  })
  test('closing a tab frees the project', async ({ context }) => {
    const id = await create()
    const second = await tab(context)
    await page.close()
    await expect.poll(async () => (await open(id, second)).state?.mode).toBe('editing')
  })
  test('a tab that does not answer loses it after three seconds, and its work becomes a version', async ({
    context,
  }) => {
    const deaf = await context.newPage()
    await deaf.addInitScript(() => {
      window.BroadcastChannel = class {
        postMessage() {}
        close() {}
      } as unknown as typeof BroadcastChannel
    })
    await deaf.goto('/')
    await deaf.waitForFunction(() => 't' in window)
    const id = await create(deaf)
    await deaf.evaluate(async () => {
      window.t.title('Written')
      await window.t.session().flush()
      window.t.kit.failing = 'QuotaExceededError'
      window.t.title('Only in memory')
      await window.t.session().flush()
    })
    const taking = open(id, page, true)
    await page.waitForFunction(() => window.t.waits().includes(3000))
    await page.evaluate(() => window.t.pass(2999))
    expect(await page.evaluate(() => window.t.waits())).toEqual([3000])
    expect(await deaf.evaluate(() => window.t.state().mode)).toBe('editing')
    await page.evaluate(() => window.t.pass(1))
    expect(await taking).toMatchObject({
      title: 'Written',
      recovery: null,
      state: { mode: 'editing' },
    })
    const left = await deaf.evaluate(() => window.t.until(({ mode }) => mode === 'readOnly'))
    expect(left.browser).toMatchObject({ kind: 'notStored' })
    // It still will not close and lose the work.
    await deaf.evaluate(() => window.t.session().close())
    expect(await deaf.evaluate(() => window.t.state().mode)).toBe('readOnly')
    await page.evaluate(async () => {
      window.t.title('Newer')
      await window.t.session().flush()
    })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Newer', 'Written'])
  })
  test('a tab that has lost the project without knowing cannot write over newer work', async () => {
    const id = await create()
    await page.evaluate(
      (id) =>
        window.t.meddle('projects', (projects) => {
          const request = projects.get(id)
          request.onsuccess = () => projects.put({ ...request.result, owner: 'p_someone' })
        }),
      id,
    )
    const state = await page.evaluate(async () => {
      window.t.title('Mine')
      await window.t.session().flush()
      return window.t.state()
    })
    expect(state).toMatchObject({ mode: 'readOnly', browser: { kind: 'inBrowser' } })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Tide'])
    expect(await page.evaluate(() => window.t.versionTitles())).toEqual([['otherTab', null, 'Mine']])
    // Nor may it change anything beside the document.
    await page.evaluate(() => window.t.session().remember({ zoom: 9 }))
    expect(await page.evaluate(() => window.t.all('projects'))).toMatchObject([
      { owner: 'p_someone', remembered: {} },
    ])
  })
  test('the same owner with an older revision cannot write either', async () => {
    const id = await create()
    await page.evaluate(
      (id) =>
        window.t.meddle('projects', (projects) => {
          const request = projects.get(id)
          request.onsuccess = () => projects.put({ ...request.result, revision: 9 })
        }),
      id,
    )
    await page.evaluate(async () => {
      window.t.title('Mine')
      await window.t.session().flush()
    })
    expect(await page.evaluate((id) => window.t.stored(id), id)).toEqual(['Tide'])
  })
})
