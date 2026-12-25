// A photo from a phone, from the maker's computer into a game: it looks the same, and tells no secrets.
import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { cleanMedia } from '../../packages/format/src/clean.ts'
import { labelledPng, labelledWebp, SECRET, WIDE } from '../../packages/format/src/testing-labels.ts'
import { begin } from '../shell/bench.ts'

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
/** Size and pixels, as this browser shows them. */
const seen = (page: Page, bytes: Uint8Array, type: string) =>
  page.evaluate(
    async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const { naturalWidth: width, naturalHeight: height } = image
      const pen = new OffscreenCanvas(width, height).getContext('2d')
      pen?.drawImage(image, 0, 0)
      return { width, height, pixels: [...(pen?.getImageData(0, 0, width, height).data ?? [])] }
    },
    `data:${type};base64,${base64(bytes)}`,
  )

test('every way a camera can be held looks the same without its label', async ({ page, browserName }) => {
  await page.goto('about:blank')
  let turns = false
  for (let way = 1; way <= 8; way++)
    for (const [extension, photo] of [
      ['png', labelledPng(way)],
      ['webp', labelledWebp(way)],
    ] as const) {
      const clean = cleanMedia(photo, extension)
      if (!clean) throw new Error('It could not be cleaned.')
      const [before, after] = [
        await seen(page, photo, `image/${extension}`),
        await seen(page, clean.bytes, `image/${extension}`),
      ]
      if (before.width !== WIDE) turns = true
      const isSame = JSON.stringify(after) === JSON.stringify(before)
      expect.soft(isSame, `${extension} ${way} ${before.width} ${after.width}`).toBe(true)
    }
  // Browsers do turn them, so the test means something. WebKit for Linux reads no such label in PNG and WebP.
  expect(turns).toBe(!(browserName === 'webkit' && process.platform === 'linux'))
})

for (const [what, type, photo] of [
  ['upright PNG', 'image/png', labelledPng(1)],
  ['turned PNG', 'image/png', labelledPng(6)],
  ['PNG turned by its second label alone', 'image/png', labelledPng(1, 6)],
  ['turned WebP', 'image/webp', labelledWebp(6)],
] as const)
  test(`${what}: imported, seen and shared`, async ({ page }, info) => {
    const { click } = await begin(page, 'Moth Supper')
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page
      .getByLabel('Picture files')
      .setInputFiles([{ name: 'photo.png', mimeType: type, buffer: Buffer.from(photo) }])
    const thing = page.getByRole('button', { name: 'photo', exact: true })
    await thing.click()
    await click(300, 60)
    await page.keyboard.press('Escape')

    // What the browser keeps, before anything is shared.
    const stored = await page.evaluate(async (secret) => {
      let files = 0
      let told = 0
      const look = async (value: unknown): Promise<void> => {
        if (value instanceof Blob) return look(new Uint8Array(await value.arrayBuffer()))
        if (value instanceof ArrayBuffer) return look(new Uint8Array(value))
        if (value instanceof Uint8Array) {
          files++
          if (new TextDecoder('latin1').decode(value).includes(secret)) told++
        } else if (typeof value === 'object' && value !== null)
          for (const each of Object.values(value)) await look(each)
      }
      for (const { name = '' } of await indexedDB.databases()) {
        const db = await new Promise<IDBDatabase>((done, fail) => {
          const asked = indexedDB.open(name)
          asked.onsuccess = () => done(asked.result)
          asked.onerror = () => fail(asked.error)
        })
        for (const store of db.objectStoreNames) {
          const all = await new Promise<unknown[]>((done) => {
            const asked = db.transaction(store).objectStore(store).getAll()
            asked.onsuccess = () => done(asked.result)
          })
          for (const each of all) await look(each)
        }
        db.close()
      }
      return { files, told }
    }, SECRET)
    expect(stored.files).toBeGreaterThan(3)
    expect(stored.told).toBe(0)

    await page.getByRole('button', { name: 'Share', exact: true }).click()
    const wait = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save the game' }).click()
    const path = info.outputPath('game.html')
    await (await wait).saveAs(path)
    const html = readFileSync(path, 'utf8')
    const project = JSON.parse(/id="project">([^<]*)</.exec(html)?.[1] ?? '')
    const files = new Map(
      [...html.matchAll(/data-file="([^"]*)">([^<]*)</g)].map(([, name, text]) => [
        name,
        Buffer.from(text ?? '', 'base64'),
      ]),
    )
    for (const file of files.values()) expect(file.includes('SECRET')).toBe(false)
    const asset = project.assets.find(({ name }: { name: string }) => name === 'photo')
    const made = files.get(asset.file)
    if (!made) throw new Error('The photo is not in the game.')
    // Turned ones are drawn again upright, so that every browser shows them alike.
    if (what.startsWith('turned')) {
      expect(asset.file).toMatch(/\.png$/)
      expect(made.includes('eXIf')).toBe(false)
    }
    const [before, after] = [
      await seen(page, photo, type),
      await seen(page, made, asset.file.endsWith('webp') ? 'image/webp' : 'image/png'),
    ]
    expect([after.width, after.height]).toEqual([before.width, before.height])
    expect([asset.width, asset.height]).toEqual([before.width, before.height])
    const most = Math.max(...after.pixels.map((part, i) => Math.abs(part - (before.pixels[i] ?? 0))))
    // Drawing it again may round a colour.
    expect(most).toBeLessThanOrEqual(what === 'upright PNG' ? 0 : 2)
  })
