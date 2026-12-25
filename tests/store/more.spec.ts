import { type BrowserContext, expect, type Page, test } from '@playwright/test'

async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.goto('/')
  await page.waitForFunction(() => 't' in window)
  return page
}
let page: Page
test.beforeEach(async ({ context }) => {
  page = await tab(context)
})
const MINUTE = 60_000

test.describe('storage that fails', () => {
  test('work goes on in memory, the maker is told since when, and it is written once there is room', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const id = await t.create()
      t.kit.failing = 'QuotaExceededError'
      const before = t.now()
      const { opened } = t
      if (!opened?.ok) return
      const sha = await opened.session.addAsset(t.bytes(7))
      opened.project = t.using(opened.project, sha)
      t.title('One')
      const first = await t.session().flush()
      t.title('Two')
      const second = await t.session().flush()
      const stored = await t.stored(id)
      const since = first.kind === 'notStored' && first.since >= before && first.since
      const same = second.kind === 'notStored' && second.since === since
      // Closing would lose it.
      const closed = await t.session().close()
      const { mode } = t.state()
      const readable = [...((await t.session().asset(sha)) ?? [])]
      t.kit.failing = null
      const later = await t.session().flush()
      return {
        first,
        same,
        stored,
        closed,
        mode,
        readable,
        later,
        end: await t.stored(id),
        assets: await t.all('assets'),
      }
    })
    expect(seen).toMatchObject({
      first: { kind: 'notStored', why: 'full' },
      same: true,
      stored: ['Tide'],
      closed: { kind: 'notStored' },
      mode: 'editing',
      readable: [7],
      later: { kind: 'inBrowser' },
      end: ['Two', 'Tide'],
    })
    expect(seen?.assets).toHaveLength(1)
  })
  test('a project still opens when there is no room, and can be edited once there is', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const id = await t.create()
      await t.session().close()
      t.kit.failing = 'QuotaExceededError'
      const opened = await t.open(id)
      t.title('One')
      const full = await t.session().flush()
      t.kit.failing = null
      await t.session().flush()
      t.title('Two')
      await t.session().close()
      return [opened, full, await t.stored(id), await t.open(id), await t.versionTitles()]
    })
    expect(seen).toMatchObject([
      { ok: true, title: 'Tide', state: { mode: 'editing' } },
      { kind: 'notStored', why: 'full' },
      ['Two', 'One'],
      { title: 'Two', recovery: null },
      [],
    ])
  })
  test('it tries again by itself', async () => {
    await page.evaluate(async () => {
      const { t } = window
      await t.create()
      t.kit.failing = 'UnknownError'
      t.title('One')
      await t.session().flush()
    })
    expect(await page.evaluate(() => window.t.state().browser)).toMatchObject({
      kind: 'notStored',
      why: 'unavailable',
    })
    await page.evaluate(() => {
      window.t.kit.failing = null
      window.t.pass(5000)
    })
    await page.evaluate(() => window.t.until(({ browser }) => browser.kind === 'inBrowser'))
  })
  test('closing can be forced', async () => {
    const mode = await page.evaluate(async () => {
      const { t } = window
      await t.create()
      t.kit.failing = 'QuotaExceededError'
      t.title('One')
      await t.session().close({ loseWork: true })
      return t.state().mode
    })
    expect(mode).toBe('closed')
  })
  test('a new project opens even with no storage at all', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      Object.defineProperty(IDBFactory.prototype, 'open', {
        value: () => {
          throw new DOMException('No', 'SecurityError')
        },
      })
      await t.create()
      t.title('Still working')
      const file = t.file(t.project())
      const { id } = t.session()
      return [
        await t.session().flush(),
        await t.store.projects(),
        await t.store.open('p_x'),
        await t.store.receive(file),
        await t.store.savedGames.write(id, { v_a: 1 }),
        await t.store.savedGames.read(id),
        await t.session().versions(),
        await t.session().keepVersion('x'),
        await t.store.remove('p_x'),
      ]
    })
    expect(seen).toEqual([
      { kind: 'notStored', why: 'unavailable', since: expect.any(Number) },
      null,
      { ok: false, why: 'unavailable' },
      { kind: 'failed', why: 'unavailable' },
      false,
      {},
      [],
      false,
      'failed',
    ])
  })
  test('a timed version that does not fit does not stop the work being written', async () => {
    const seen = await page.evaluate(async (minute) => {
      const { t } = window
      const id = await t.create()
      for (let i = 0; i < 11; i++) {
        t.title(`${i}`)
        t.kit.skew += minute
      }
      const { add } = IDBObjectStore.prototype
      IDBObjectStore.prototype.add = () => {
        throw new DOMException('No', 'QuotaExceededError')
      }
      t.title('Work')
      const copy = await t.session().flush()
      const versions = (await t.session().versions()).length
      IDBObjectStore.prototype.add = add
      t.title('More')
      await t.session().flush()
      return [copy.kind, versions, await t.stored(id), await t.versionTitles()]
    }, MINUTE)
    expect(seen).toEqual(['inBrowser', 0, ['More', 'Work'], [['timed', null, 'More']]])
  })
  test('if the browser deletes everything while the project is open, it is all written again', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const id = await t.create(undefined, undefined)
      const { opened } = t
      if (!opened?.ok) return
      const sha = await opened.session.addAsset(t.bytes(5))
      opened.project = t.using(opened.project, sha)
      t.title('Kept in memory')
      await opened.session.remember({ zoom: 3 })
      await t.session().flush()
      await new Promise((done, failed) => {
        const request = indexedDB.deleteDatabase('knockabout')
        request.onsuccess = done
        request.onerror = failed
      })
      // Nothing was changed, and still the flush before Play notices.
      const copy = await t.session().flush()
      const first = [await t.stored(id), (await t.all('assets')).length]
      for (const name of ['projects', 'documents', 'assets'] as const)
        await t.meddle(name, (all) => all.clear())
      t.title('And again')
      await t.session().flush()
      await t.session().close()
      const again = await t.open(id)
      return {
        copy,
        first,
        again,
        bytes: [...((await t.session().asset(sha)) ?? [])],
        zoom: t.opened?.ok && t.opened.remembered,
      }
    })
    expect(seen).toMatchObject({
      copy: { kind: 'inBrowser' },
      first: [['Kept in memory'], 1],
      again: { title: 'And again', recovery: null, state: { missing: [] } },
      bytes: [5],
      zoom: { zoom: 3 },
    })
  })
  test('files the browser has lost are named', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const session = (await t.store.create(t.project())).session
      const sha = await session.addAsset(t.bytes(5))
      await session.close()
      const gone = '0'.repeat(64)
      const id = await t.create(t.using(t.project(), sha, gone), new Map([[sha, t.bytes(5)]]))
      const created = t.state().missing
      await t.session().close()
      await t.meddle('assets', (assets) => assets.clear())
      await t.open(id)
      const { opened } = t
      if (!opened?.ok) return
      const { files, missing } = await opened.session.assets(opened.project)
      return {
        gone,
        sha,
        created,
        opened: t.state().missing,
        files: files.size,
        missing,
        none: await opened.session.asset(sha),
      }
    })
    expect(seen?.created).toEqual([seen?.gone])
    expect(seen).toMatchObject({
      opened: [seen?.sha, seen?.gone],
      files: 0,
      missing: [seen?.sha, seen?.gone],
      none: null,
    })
  })
  test('asks the browser once to keep the data, after the first real edit', async () => {
    const asked = await page.evaluate(async () => {
      const { t } = window
      let asked = 0
      StorageManager.prototype.persist = async () => {
        asked++
        return false
      }
      await t.create()
      const out: unknown[] = [asked, t.state().persistent]
      t.title('One')
      t.title('Two')
      await t.until(({ persistent }) => persistent !== null)
      return [...out, asked, t.state().persistent]
    })
    expect(asked).toEqual([0, null, 1, false])
  })
})

test.describe('a file that is opened', () => {
  test('new, or the same as before, just opens', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const session = (await t.store.create(t.project())).session
      const sha = await session.addAsset(t.bytes(5))
      await session.close()
      await t.store.remove(session.id)
      const file = t.file(t.using(t.project(), sha), new Map([[sha, t.bytes(5)]]))
      const first = await t.store.receive(file)
      await t.meddle('assets', (assets) => assets.clear())
      // The order of the keys is not a difference.
      const project = Object.fromEntries(Object.entries(file.project).reverse()) as typeof file.project
      const second = await t.store.receive({ ...file, project })
      const opened = await t.open('p_beach')
      return { first, second, opened, count: (await t.store.projects())?.length }
    })
    expect(seen).toMatchObject({
      first: { kind: 'ready', id: 'p_beach', was: 'new' },
      second: { kind: 'ready', id: 'p_beach', was: 'same' },
      opened: {
        recovery: null,
        state: { missing: [], file: { kind: 'upToDate', at: 1000, name: 'tide.knock', how: 'opened' } },
      },
      count: 1,
    })
  })
  /** Mine is edited and has a saved game; then a friend's comes with the same id. */
  const setUp = () =>
    page.evaluate(async () => {
      const { t } = window
      await t.store.receive(t.file(t.project('Mine')))
      await t.open('p_beach')
      t.title('Mine, edited')
      await t.session().remember({ zoom: 2 })
      await t.session().close()
      await t.store.savedGames.write('p_beach', { v_score: 40 })
    })
  const everything = () =>
    page.evaluate(async () =>
      Promise.all(
        (['projects', 'documents', 'assets', 'versions', 'savedValues'] as const).map((name) =>
          window.t.all(name),
        ),
      ),
    )

  test('with the same id but other contents, asks, and writes nothing until told', async () => {
    await setUp()
    const before = await everything()
    const seen = await page.evaluate(async () => {
      const received = await window.t.store.receive(window.t.file(window.t.project('Friend')))
      return received.kind === 'differs' && received.mine
    })
    expect(seen).toMatchObject({ title: 'Mine, edited', changedAt: expect.any(Number) })
    expect(await everything()).toEqual(before)
  })
  test('opened as a copy, leaves mine exactly as it was', async () => {
    await setUp()
    const mine = await page.evaluate(() => window.t.all('documents'))
    const seen = await page.evaluate(async () => {
      const { t } = window
      const received = await t.store.receive(t.file(t.project('Friend')))
      if (received.kind !== 'differs') return
      const result = await received.openAsCopy()
      if (!result.ok) return
      const copy = await t.open(result.id)
      const inside = t.opened?.ok && t.opened.project.id
      return {
        copy,
        inside,
        id: result.id,
        saved: await t.store.savedGames.read(result.id),
        mine: await t.stored('p_beach'),
      }
    })
    expect(seen).toMatchObject({ copy: { title: 'Friend' }, saved: {}, mine: ['Mine, edited', 'Mine'] })
    expect(seen?.id).not.toBe('p_beach')
    expect(seen?.inside).toBe(seen?.id)
    expect(await page.evaluate(() => window.t.all('documents'))).toEqual(expect.arrayContaining(mine))
    expect(await page.evaluate(() => window.t.store.savedGames.read('p_beach'))).toEqual({ v_score: 40 })
    expect(await page.evaluate(async () => (await window.t.store.projects())?.length)).toBe(2)
  })
  test('a copy never writes back to the file it came from; a new project does', async ({ browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit gives no file handles to keep')
    const seen = await page.evaluate(async () => {
      const { t } = window
      const folder = await navigator.storage.getDirectory()
      const handle = await folder.getFileHandle('friend.knock', { create: true })
      await t.store.receive(t.file(t.project('Mine'), new Map(), { handle }))
      const received = await t.store.receive(t.file(t.project('Friend'), new Map(), { handle }))
      if (received.kind === 'differs') await received.openAsCopy()
      return (await t.all('fileHandles')).map(({ project }) => project)
    })
    expect(seen).toEqual(['p_beach'])
  })
  test('replacing keeps mine as a named version, and the saved game', async () => {
    await setUp()
    const seen = await page.evaluate(async () => {
      const { t } = window
      const received = await t.store.receive(t.file(t.project('Friend')))
      if (received.kind !== 'differs') return
      const result = await received.replaceMine()
      const opened = await t.open('p_beach')
      return {
        result,
        opened,
        versions: await t.versionTitles(),
        saved: await t.store.savedGames.read('p_beach'),
        count: (await t.store.projects())?.length,
      }
    })
    expect(seen).toEqual({
      result: { ok: true, id: 'p_beach' },
      opened: expect.objectContaining({ title: 'Friend', recovery: null }),
      versions: [['replaced', 'Before tide.knock replaced it', 'Mine, edited']],
      saved: { v_score: 40 },
      count: 1,
    })
  })
  test('replacing takes the project from another tab, with its last edit in the version kept', async ({
    context,
  }) => {
    await setUp()
    const other = await tab(context)
    await other.evaluate(async () => {
      await window.t.open('p_beach')
      window.t.title('Being edited')
    })
    const versions = await page.evaluate(async () => {
      const { t } = window
      const received = await t.store.receive(t.file(t.project('Friend')))
      if (received.kind !== 'differs') return
      await received.replaceMine()
      await t.open('p_beach')
      return t.versionTitles()
    })
    expect(versions).toEqual([['replaced', 'Before tide.knock replaced it', 'Being edited']])
    expect(await other.evaluate(() => window.t.state().mode)).toBe('readOnly')
  })
  test('if there is no room, nothing at all has changed', async () => {
    await setUp()
    const before = await everything()
    const seen = await page.evaluate(async () => {
      const { t } = window
      const received = await t.store.receive(t.file(t.project('Friend')))
      if (received.kind !== 'differs') return
      t.kit.failing = 'QuotaExceededError'
      const out = [
        await received.openAsCopy(),
        await received.replaceMine(),
        await t.store.receive(t.file({ ...t.project(), id: 'p_new' })),
      ]
      t.kit.failing = null
      return out
    })
    expect(seen).toEqual([
      { ok: false, why: 'full' },
      { ok: false, why: 'full' },
      { kind: 'failed', why: 'full' },
    ])
    expect(await everything()).toEqual(before)
  })
  test('while mine is damaged beyond reading, still does not write over it', async () => {
    await setUp()
    const seen = await page.evaluate(async () => {
      const { t } = window
      const slots = await t.all<Record<string, unknown>>('documents')
      await t.meddle('documents', (all) => {
        for (const slot of slots) all.put({ ...slot, text: 'damaged' })
      })
      const received = await t.store.receive(t.file(t.project('Friend')))
      if (received.kind !== 'differs') return received.kind
      await received.replaceMine()
      return [received.mine.title, (await t.all('versions')).map(({ text, why }) => [text, why])]
    })
    expect(seen).toEqual(['Mine, edited', [['damaged', 'replaced']]])
  })
  test('is refused if a file inside does not match its name', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const sha = 'a'.repeat(64)
      await t.store.projects()
      const received = await t.store.receive(t.file(t.using(t.project(), sha), new Map([[sha, t.bytes(1)]])))
      return [received.kind, await t.all('assets'), await t.store.projects()]
    })
    expect(seen).toEqual(['failed', [], []])
  })
  test('by two tabs at once is stored once', async ({ context }) => {
    const other = await tab(context)
    const receive = (on: Page, title: string) =>
      on.evaluate(
        async (title) => (await window.t.store.receive(window.t.file(window.t.project(title)))).kind,
        title,
      )
    const kinds = await Promise.all([receive(page, 'One'), receive(other, 'Two')])
    expect(kinds.sort()).toEqual(['differs', 'ready'])
    expect(await page.evaluate(async () => (await window.t.all('documents')).length)).toBe(1)
  })
})

test.describe('saved games', () => {
  test('are apart from the project, and go only with it', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const one = await t.create()
      const { savedGames } = t.store
      const before = await t.all('documents')
      const wrote = await savedGames.write(one, { v_best: 9, v_name: 'Ann', v_done: true })
      const same = JSON.stringify(before) === JSON.stringify(await t.all('documents'))
      const out: unknown[] = [
        wrote,
        same,
        t.state().file.kind,
        await savedGames.read(one),
        await savedGames.read('p_other'),
      ]
      await savedGames.write('p_other', { v_best: 1 })
      await savedGames.forget('p_other')
      out.push(await savedGames.read('p_other'), await savedGames.read(one))
      await t.session().close()
      await t.store.remove(one)
      return [...out, await savedGames.read(one)]
    })
    const game = { v_best: 9, v_name: 'Ann', v_done: true }
    expect(seen).toEqual([true, true, 'none', game, {}, {}, game, {}])
  })
})

test.describe('versions', () => {
  test('one for every ten minutes of editing, not of the clock', async () => {
    const seen = await page.evaluate(async (minute) => {
      const { t } = window
      await t.create()
      const edit = async (title: string, minutes: number) => {
        t.kit.skew += minutes * minute
        t.title(title)
        await t.session().flush()
      }
      await edit('0', 0)
      // An hour away counts as one minute.
      await edit('1', 60)
      for (let i = 2; i <= 9; i++) await edit(`${i}`, 1)
      const early = await t.versionTitles()
      await edit('10', 1)
      const [first] = await t.session().versions()
      for (let i = 11; i <= 20; i++) await edit(`${i}`, 1)
      return [early, await t.versionTitles(), first?.at === t.now() - 10 * minute]
    }, MINUTE)
    expect(seen).toEqual([
      [],
      [
        ['timed', null, '20'],
        ['timed', null, '10'],
      ],
      true,
    ])
  })
  test('the last 20 are kept, and every named one', async () => {
    const titles = await page.evaluate(async (minute) => {
      const { t } = window
      await t.create()
      t.title('Named')
      await t.session().keepVersion('first try')
      for (let i = 0; i < 230; i++) {
        t.kit.skew += minute
        t.title(`${i}`)
        if (i % 10 === 9) await t.session().flush()
      }
      return t.versionTitles()
    }, MINUTE)
    expect(titles.filter(([why]) => why === 'timed')).toHaveLength(20)
    expect(titles[0]).toEqual(['timed', null, '229'])
    expect(titles.at(-1)).toEqual(['named', 'first try', 'Named'])
  })
  test('cannot be read through another project, and bring their pictures', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      await t.create()
      const { opened } = t
      if (!opened?.ok) return
      const sha = await opened.session.addAsset(t.bytes(4))
      opened.project = t.using(opened.project, sha)
      t.title('With picture')
      await opened.session.keepVersion('v')
      const [version] = await opened.session.versions()
      opened.project = t.using(opened.project)
      t.title('One')
      await opened.session.flush()
      t.title('Two')
      await opened.session.close()
      const tidied = await t.store.tidy()
      const { session } = await t.store.create(t.project())
      return [await session.readVersion(version?.id as number), tidied, (await t.all('assets')).length]
    })
    expect(seen).toEqual([null, { files: 0, bytes: 0 }, 1])
  })
})

test.describe('the file', () => {
  test('is reminded of after ten minutes of work, then after thirty more, and on reopening', async () => {
    const seen = await page.evaluate(async (minute) => {
      const { t } = window
      Reflect.deleteProperty(window, 'showSaveFilePicker')
      const id = await t.create()
      const out: boolean[] = []
      const work = (minutes: number) => {
        for (let i = 0; i < minutes; i++) {
          t.kit.skew += minute
          t.title(`${t.kit.skew}`)
        }
        out.push(t.state().reminder)
      }
      t.title('start')
      work(9)
      work(1)
      t.session().reminded()
      out.push(t.state().reminder)
      work(29)
      work(1)
      t.session().reminded()
      await t.session().close()
      await t.open(id)
      out.push(t.state().reminder)
      t.session().reminded()
      out.push(t.state().reminder)
      await t.session().saveFile({ name: 'a.knock', make: async () => t.bytes(1) })
      t.title('after')
      work(9)
      work(1)
      return out
    }, MINUTE)
    expect(seen).toEqual([false, true, false, false, true, true, false, false, true])
  })
  test('is a download where the browser cannot write back, and says no more than that', async ({
    browserName,
  }) => {
    if (browserName === 'chromium')
      await page.evaluate(() => Reflect.deleteProperty(window, 'showSaveFilePicker'))
    const wait = page.waitForEvent('download')
    const seen = await page.evaluate(async () => {
      const { t } = window
      await t.create()
      t.title('One')
      const result = await t
        .session()
        .saveFile({ name: 'tide.knock', make: async () => t.bytes(80, 75, 3, 4) })
      const state = t.state().file
      t.title('Two')
      return [result, state, t.state().file.kind]
    })
    const download = await wait
    expect(download.suggestedFilename()).toBe('tide.knock')
    // What the browser was given to save, a minute later. Putting it on the disk is the browser's work, and in Firefox
    // that can take many seconds.
    const given = await page.evaluate(async (url) => {
      window.t.pass(59_999)
      return [...new Uint8Array(await (await fetch(url)).arrayBuffer())]
    }, download.url())
    expect(given).toEqual([80, 75, 3, 4])
    expect(seen).toMatchObject([
      { kind: 'sentToDownloads', name: 'tide.knock' },
      { kind: 'upToDate', how: 'sentToDownloads' },
      'behind',
    ])
  })
  test('goes to the downloads on request, and the file written before is written again later', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      let asked = 0
      let written = 0
      const handle = {
        name: 'mine.knock',
        getFile: async () => ({ lastModified: 1 }),
        createWritable: async () => ({
          write: async () => {
            written += 1
          },
          close: async () => {},
        }),
      }
      Object.assign(window, {
        showSaveFilePicker: async () => {
          asked += 1
          return handle
        },
      })
      const make = async () => t.bytes(1)
      await t.create()
      t.title('One')
      const out: unknown[] = []
      for (const downloads of [false, true, false]) {
        const { kind } = await t.session().saveFile({ name: 'tide.knock', make, downloads })
        const { file } = t.state()
        out.push([kind, file.kind === 'none' ? null : file.how, asked, written])
      }
      return out
    })
    expect(seen).toEqual([
      ['written', 'written', 1, 1],
      ['sentToDownloads', 'sentToDownloads', 1, 1],
      ['written', 'written', 1, 2],
    ])
  })
  test('is not up to date if the project changed while it was being made, or making it failed', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      Reflect.deleteProperty(window, 'showSaveFilePicker')
      await t.create()
      const failed = await t.session().saveFile({
        name: 'a.knock',
        make: () => Promise.reject(new Error('no')),
      })
      const none = t.state().file.kind
      await t.session().saveFile({
        name: 'a.knock',
        make: async () => {
          t.title('Meanwhile')
          return t.bytes(1)
        },
      })
      return [failed.kind, none, t.state().file.kind]
    })
    expect(seen).toEqual(['failed', 'none', 'behind'])
  })
  test('stays up to date if the bench hands over the same project again', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      Reflect.deleteProperty(window, 'showSaveFilePicker')
      await t.create()
      t.title('One')
      await t.session().saveFile({ name: 'a.knock', make: async () => t.bytes(1) })
      if (t.opened?.ok) t.session().changed(t.opened.project)
      return [t.state().file.kind, t.state().browser.kind]
    })
    expect(seen).toEqual(['upToDate', 'inBrowser'])
  })
  // The browser's own dialog cannot be driven, so the picker here gives a real handle from its private file system.
  test('is written back to the chosen file, unless something else has changed it', async ({
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium has showSaveFilePicker')
    const seen = await page.evaluate(async () => {
      const { t } = window
      const folder = await navigator.storage.getDirectory()
      const asked: string[] = []
      const answers: (() => Promise<FileSystemFileHandle>)[] = []
      Object.assign(window, {
        showSaveFilePicker: ({ suggestedName }: { suggestedName: string }) => {
          asked.push(suggestedName)
          return (answers.shift() ?? (() => folder.getFileHandle('one.knock', { create: true })))()
        },
      })
      const read = async (name: string) => [
        ...new Uint8Array(await (await (await folder.getFileHandle(name)).getFile()).arrayBuffer()),
      ]
      const save = (value: number, more = {}) =>
        t.session().saveFile({ name: 'tide.knock', make: async () => t.bytes(value), ...more })
      const out: Record<string, unknown> = {}
      const id = await t.create()
      answers.push(() => Promise.reject(new DOMException('', 'AbortError')))
      out.cancelled = [await save(0), t.state().file.kind]
      out.first = [await save(1), await read('one.knock'), t.state().file]
      t.title('Two')
      out.again = [await save(2), await read('one.knock'), asked.length]
      // The handle outlives the page's session.
      await t.session().close()
      const reopened = await t.open(id)
      out.reopened = reopened.state?.file.kind
      t.title('Three')
      out.third = [await save(3), await read('one.knock'), asked.length]

      const other = await folder.getFileHandle('one.knock')
      const { lastModified } = await other.getFile()
      // Until the disk's clock has moved on.
      do {
        const writer = await other.createWritable()
        await writer.write(new Uint8Array([99]))
        await writer.close()
      } while ((await other.getFile()).lastModified === lastModified)
      t.title('Four')
      out.outside = [await save(4), await read('one.knock'), t.state().file.kind]
      out.overwrite = [await save(5, { overwrite: true }), await read('one.knock'), t.state().file.kind]
      answers.push(() => folder.getFileHandle('two.knock', { create: true }))
      out.elsewhere = [await save(6, { elsewhere: true }), await read('one.knock'), await read('two.knock')]
      await folder.removeEntry('two.knock')
      out.gone = [await save(7), asked.length, await read('one.knock')]
      return out
    })
    const one = { kind: 'written', name: 'one.knock' }
    expect(seen).toMatchObject({
      cancelled: [{ kind: 'cancelled' }, 'none'],
      first: [one, [1], { kind: 'upToDate', name: 'one.knock', how: 'written' }],
      again: [one, [2], 2],
      reopened: 'upToDate',
      third: [one, [3], 2],
      outside: [{ kind: 'changedOutside', name: 'one.knock', at: expect.any(Number) }, [99], 'behind'],
      overwrite: [one, [5], 'upToDate'],
      elsewhere: [{ kind: 'written', name: 'two.knock' }, [5], [6]],
      gone: [one, 4, [7]],
    })
  })
})

test.describe('Home', () => {
  test('lists projects, newest first, with their file and picture, and hears of changes', async ({
    context,
  }) => {
    const other = await tab(context)
    await other.evaluate(() => {
      const heard = { count: 0 }
      Object.assign(window, { heard })
      window.t.store.subscribe(() => heard.count++)
    })
    const heard = () => other.evaluate(() => (window as unknown as { heard: { count: number } }).heard.count)
    const seen = await page.evaluate(async () => {
      const { t } = window
      Reflect.deleteProperty(window, 'showSaveFilePicker')
      await t.create(t.project('Old'))
      await t.session().setPicture(t.bytes(9, 9))
      await t.session().saveFile({ name: 'old.knock', make: async () => t.bytes(1) })
      await t.session().close()
      t.kit.skew += 1000
      await t.create(t.project('New'))
      const list = await t.store.projects()
      return list?.map(({ title, file, picture }) => [title, file.kind, picture && [...picture]])
    })
    expect(seen).toEqual([
      ['New', 'none', null],
      ['Old', 'upToDate', [9, 9]],
    ])
    await expect.poll(heard).toBeGreaterThan(1)
    const list = await other.evaluate(async () =>
      (await window.t.store.projects())?.map(({ title }) => title),
    )
    expect(list).toEqual(['New', 'Old'])
  })
  test('removes a project and all that is its own, but not while it is open', async ({ context }) => {
    const other = await tab(context)
    const id = await other.evaluate(async () => {
      const id = await window.t.create()
      await window.t.session().keepVersion('v')
      return id
    })
    const remove = () => page.evaluate((id) => window.t.store.remove(id), id)
    expect(await remove()).toBe('open')
    await page.evaluate(() => window.t.create(window.t.project('Mine')))
    await other.evaluate(() => window.t.session().close())
    expect(await remove()).toBe('removed')
    const left = await page.evaluate(async () => [
      (await window.t.store.projects())?.map(({ title }) => title),
      (await window.t.all('documents')).length,
      (await window.t.all('versions')).length,
    ])
    expect(left).toEqual([['Mine'], 1, 0])
    expect(await page.evaluate((id) => window.t.open(id), id)).toEqual({ ok: false, why: 'notHere' })
  })
  test('closing is over only when any tab can have the project, however often it is closed', async () => {
    const seen = await page.evaluate(async () => {
      const { t } = window
      const id = await t.create()
      // Browsers free a lock some time after they say so. An answer to this question comes after that.
      const answers: (() => void)[] = []
      const { query } = LockManager.prototype
      LockManager.prototype.query = function () {
        return new Promise((done) => answers.push(() => done(query.call(this))))
      }
      const over: string[] = []
      const closing = ['first', 'second'].map((name) =>
        t
          .session()
          .close()
          .then(() => over.push(name)),
      )
      while (t.state().mode !== 'closed' || answers.length < 2) await t.sleep(1)
      // Every write is over by now, so nothing but the locks can still hold it up.
      await t.store.projects()
      const early = [...over]
      for (const answer of answers) answer()
      LockManager.prototype.query = query
      await Promise.all(closing)
      return [early, over.length, await t.store.remove(id)]
    })
    expect(seen).toEqual([[], 2, 'removed'])
  })
  test('tidies away files that nothing uses, never while a project is open anywhere', async ({ context }) => {
    const other = await tab(context)
    const id = await page.evaluate(async () => {
      const { t } = window
      const id = await t.create()
      const { opened } = t
      if (!opened?.ok) return ''
      const used = await opened.session.addAsset(t.bytes(1))
      await opened.session.addAsset(t.bytes(2, 2, 2))
      opened.project = t.using(opened.project, used)
      t.title('One')
      await opened.session.close()
      return id
    })
    await other.evaluate((id) => window.t.open(id), id)
    expect(await page.evaluate(() => window.t.store.tidy())).toBe('projectOpen')
    await other.evaluate(() => window.t.session().close())
    expect(await page.evaluate(() => window.t.store.tidy())).toEqual({ files: 1, bytes: 3 })
    expect(await page.evaluate((id) => window.t.open(id), id)).toMatchObject({ state: { missing: [] } })
  })
  test('says how much room there is', async () => {
    const room = await page.evaluate(() => window.t.store.room())
    expect(room?.free).toBeGreaterThan(0)
    // Browsers only estimate, so more may be used than there is.
    const over = await page.evaluate(() => {
      navigator.storage.estimate = async () => ({ usage: 150, quota: 100 })
      return window.t.store.room()
    })
    expect(over).toEqual({ used: 150, free: 0 })
  })
  test('the store asks nothing of the network', async () => {
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.evaluate(async () => {
      await window.t.create()
      window.t.title('x')
      await window.t.session().close()
      await window.t.store.tidy()
    })
    expect(asked).toEqual([])
  })
})
