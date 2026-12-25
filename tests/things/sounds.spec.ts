// Sounds in the editor. Nobody can hear them here: what is checked is that the right bytes are played and kept.

import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import {
  labelledMp3,
  labelledWav,
  plainMp3,
  plainWav,
  SECRET,
} from '../../packages/format/src/testing-labels.ts'
import { begin, inARow } from '../shell/bench.ts'
import { standStill } from '../shell/clock.ts'
import { expect, test } from '../shell/test.ts'

const record = JSON.parse(
  readFileSync(new URL('../../packages/soundmaker/ready/record.json', import.meta.url), 'utf8'),
) as { items: { name: string; sha256: string; seconds: number }[] }
const ready = (name: string) => {
  const item = record.items.find((each) => each.name === name)
  if (!item) throw new Error(`${name} is not on record`)
  return item
}
declare global {
  interface Window {
    heard: { seconds: number; volume: number }[]
    playing: number
  }
}
/**
 * Notes the length and volume of each sound that starts in the editor's own page, and how many go on. One that was told to
 * stop does not: when the browser says that it ended depends on the computer's sound card, which GitHub's has not.
 */
async function ears(page: Page) {
  await page.addInitScript(() => {
    window.heard = []
    window.playing = 0
    const { start } = AudioBufferSourceNode.prototype
    const { connect } = AudioNode.prototype
    const next = new WeakMap<AudioNode, AudioNode>()
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode, ...rest: number[]) {
      next.set(this, to)
      return (connect as (...all: unknown[]) => AudioNode).call(this, to, ...rest)
    } as typeof connect
    const goes = new WeakSet<AudioNode>()
    const ends = (source: AudioNode) => {
      if (goes.delete(source)) window.playing--
    }
    const { stop } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.stop = function (...when) {
      ends(this)
      return stop.apply(this, when)
    }
    AudioBufferSourceNode.prototype.start = function (...when) {
      const gain = next.get(this)
      window.playing++
      goes.add(this)
      this.addEventListener('ended', () => ends(this))
      window.heard.push({
        seconds: this.buffer?.duration ?? 0,
        volume: gain instanceof GainNode ? gain.gain.value : 1,
      })
      return start.apply(this, when)
    }
  })
  return {
    count: () => page.evaluate(() => window.heard.length),
    playing: () => page.evaluate(() => window.playing),
    async last(name: string, volume = 1) {
      await expect
        .poll(() => page.evaluate(() => window.heard.at(-1)?.seconds ?? 0))
        .toBeCloseTo(ready(name).seconds, 2)
      // The same sound may have been heard just before, at another volume: so this waits too.
      await expect.poll(() => page.evaluate(() => window.heard.at(-1)?.volume ?? -1)).toBeCloseTo(volume, 2)
    },
  }
}
/** The names of the files that the browser keeps: each is the hash of its bytes. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const found: string[] = []
    for (const { name = '' } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((done) => {
        const asked = indexedDB.open(name)
        asked.onsuccess = () => done(asked.result)
      })
      if (db.objectStoreNames.contains('assets'))
        found.push(
          ...(await new Promise<string[]>((done) => {
            const asked = db.transaction('assets').objectStore('assets').getAllKeys()
            asked.onsuccess = () => done(asked.result as string[])
          })),
        )
      db.close()
    }
    return found
  })
const option = (page: Page, name: string) => page.getByRole('option', { name: new RegExp(`^${name}\\.`) })
const picker = (page: Page) => page.getByRole('combobox', { name: 'which sound?' })
async function ruleThatPlays(page: Page) {
  await page.getByRole('application').focus()
  await inARow(page, 'g', 'r')
  await expect(page.locator('[data-pane="rulebook"] [data-first-focus]').first()).toBeFocused()
  await page.keyboard.press('n')
  await page.keyboard.type('mothball touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('play sound')
  await page.keyboard.press('Enter')
  await expect(picker(page)).toBeFocused()
}
const undo = (page: Page, words: string) =>
  expect(page.getByRole('button', { name: `Undo: ${words}` })).toBeVisible()

test('a rule needs a sound: hear one, hear another, use it', async ({ page }) => {
  const ear = await ears(page)
  await begin(page, 'Moth Supper')
  const rules = page.locator('.rb-rule')
  const before = await rules.count()
  await ruleThatPlays(page)
  await option(page, 'Zap').click()
  await ear.last('Zap')
  await expect(page.getByRole('button', { name: 'Use Zap' })).toBeVisible()
  await option(page, 'Jump').click()
  await ear.last('Jump')
  // The same one again.
  const heard = await ear.count()
  await option(page, 'Jump').click()
  await expect.poll(ear.count).toBe(heard + 1)
  await expect(picker(page)).toBeFocused()
  await page.getByRole('button', { name: 'Use Jump' }).click()
  await expect(picker(page)).toHaveCount(0)
  await expect(rules.first()).toContainText(/play sound ?Jump/)
  await page.keyboard.press('Escape')
  await undo(page, 'add a rule')
  // Every browser works out the very same file.
  expect(await kept(page)).toContain(ready('Jump').sha256)
  // One step: the rule and its sound.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rules).toHaveCount(before)
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type('sound')
  await page.getByRole('menuitem', { name: /^Sounds/ }).click()
  await expect(page.getByRole('group', { name: 'In this game' })).toHaveCount(0)
})

test('with the keys alone: type, arrows, Space, Enter, Esc', async ({ page }) => {
  const ear = await ears(page)
  await begin(page, 'Moth Supper')
  await ruleThatPlays(page)
  const chosen = page.getByRole('option', { selected: true })
  await expect(chosen).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(picker(page)).toHaveValue(' ')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowDown')
  await expect(chosen).toHaveAccessibleName(/^Pick up\. Two bright notes/)
  expect(await ear.count()).toBe(0)
  await page.keyboard.press('Space')
  await ear.last('Pick up')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  // Round to the end of the list, past our first thirteen and all of the Shelf.
  const all = await page.getByRole('option').count()
  expect(all).toBeGreaterThan(150)
  await expect(chosen).toHaveAttribute('data-at', String(all - 1))
  // Another word for it.
  await page.keyboard.type('laser')
  await expect(chosen).toHaveAccessibleName(/^(Zap|.*[Ll]aser)/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('option')).toHaveCount(all)
  await page.keyboard.type('trombone')
  await expect(page.getByText('No sound is called that.')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(picker(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.type('pick up')
  await page.keyboard.press('Enter')
  await expect(page.locator('.rb-rule').first()).toContainText(/play sound ?Pick up/)
})

test('from Find: add one, and it is not offered twice', async ({ page }) => {
  await begin(page, 'Moth Supper')
  const open = async () => {
    await page.getByRole('button', { name: /^Find/ }).click()
    await page.keyboard.type('sound')
    await page.getByRole('menuitem', { name: /^Sounds/ }).click()
  }
  await open()
  const sheet = page.getByRole('dialog', { name: 'Sounds' })
  await option(page, 'Win').click()
  await sheet.getByRole('button', { name: 'Add Win to the game' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('Win is in the game now. A rule can play it')).toBeVisible()
  await undo(page, 'add the sound Win')
  await open()
  await expect(sheet.getByRole('group', { name: 'In this game' }).getByRole('option')).toHaveCount(1)
  await expect(option(page, 'Win')).toHaveCount(1)
  // Its licence is where the others are.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type('Project')
  await page.getByRole('menuitem', { name: /^Project/ }).click()
  await expect(page.getByRole('listitem').filter({ hasText: /^Win / })).toContainText(
    'Knockabout (made with AI), CC0-1.0',
  )
})

test('from Details: what a Thing sounds like as it moves', async ({ page }) => {
  const { details } = await begin(page, 'Moth Supper')
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crumb' }).click()
  await details.getByRole('button', { name: 'While it shows: No sound. Choose another' }).click()
  const sheet = page.getByRole('dialog', { name: 'While it shows' })
  await option(page, 'Land').click()
  await sheet.getByRole('button', { name: 'Use Land' }).click()
  await expect(sheet).toBeHidden()
  await expect(details.getByRole('button', { name: 'While it shows: Land. Choose another' })).toBeFocused()
  await undo(page, 'change what Crumb sounds like')
  await expect(details.getByRole('textbox', { name: 'Once every' })).toHaveValue('32')
  await details.getByRole('button', { name: 'No sound' }).click()
  await expect(details.getByRole('textbox', { name: 'Once every' })).toHaveCount(0)
})

test('juice brings its own sound, and Try it plays it', async ({ page }) => {
  const ear = await ears(page)
  await begin(page, 'Moth Supper')
  await page.locator('.rb-rule').filter({ hasText: 'Score' }).first().getByText('Score').first().click()
  await page.locator('.rulebook').getByRole('button', { name: '+ Effect' }).last().click()
  const juice = page.getByRole('group', { name: 'Effect' })
  await ear.last('Pick up', 0.6)
  await expect.poll(() => kept(page)).toContain(ready('Pick up').sha256)
  await juice.getByRole('button', { name: 'Adjust' }).click()
  await juice.getByRole('button', { name: 'Sound: Pick up. Choose another' }).click()
  await option(page, 'Pop').click()
  await page.getByRole('button', { name: 'Use Pop' }).click()
  await expect(juice.getByRole('button', { name: 'Sound: Pop. Choose another' })).toBeVisible()
  const heard = await ear.count()
  await juice.getByRole('button', { name: 'Try it' }).click()
  await expect.poll(ear.count).toBe(heard + 1)
  await ear.last('Pop', 0.6)
  // It is louder at a greater strength, until the maker chooses a volume.
  await juice.getByRole('radio', { name: 'Huge' }).click()
  await ear.last('Pop', 1)
  const volume = juice.getByRole('textbox', { name: 'Volume' })
  await volume.fill('30')
  await volume.press('Enter')
  await juice.getByRole('radio', { name: 'Faint' }).click()
  await expect(volume).toHaveValue('30')
  await juice.getByRole('radio', { name: 'Explosion' }).click()
  await ear.last('Boom', 0.24)
  await expect(juice.getByRole('button', { name: 'Sound: Boom. Choose another' })).toBeVisible()
  await expect(volume).toHaveValue('24')
})

const slider = (page: Page, name: string) => page.getByRole('slider', { name })
const finder = async (page: Page, words: string) => {
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type(words)
  await page
    .getByRole('menuitem', { name: new RegExp(`^${words}`, 'i') })
    .first()
    .click()
}

test('make a sound: a kind, more like it, a slider, its own Undo, and keep it', async ({ page }) => {
  await page.clock.install()
  const ear = await ears(page)
  await begin(page, 'Moth Supper')
  await ruleThatPlays(page)
  await page.getByRole('button', { name: 'Make a new one' }).click()
  const kinds = page.getByRole('group', { name: 'Kinds of sound' })
  await expect(kinds.getByRole('button').first()).toBeFocused()
  await kinds.getByRole('button', { name: 'Explosion' }).click()
  await expect.poll(ear.count).toBe(1)
  const shape = page.getByRole('img', { name: /^The shape of/ })
  const drawn = () => shape.evaluate((it) => (it as HTMLCanvasElement).toDataURL())
  const first = await drawn()
  await page.getByRole('button', { name: 'More like this' }).click()
  await expect.poll(ear.count).toBe(2)
  await expect.poll(drawn).not.toBe(first)
  // Moving a slider is one step, heard once when it rests. The page's time stands still meanwhile, or a slow
  // computer would rest between two presses.
  await slider(page, 'Pitch').focus()
  await standStill(page)
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuetext', '5 steps higher')
  expect(await ear.count()).toBe(2)
  await page.clock.resume()
  await expect.poll(ear.count).toBe(3)
  const undoIt = page.getByRole('button', { name: 'Undo this sound' })
  await page.keyboard.press('ControlOrMeta+z')
  await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuetext', 'as made')
  await undoIt.click()
  // Back at the first one, and the rule is untouched.
  await expect.poll(drawn).toBe(first)
  await expect(page.getByText('play sound')).toBeVisible()
  const again = page.getByRole('button', { name: 'Redo this sound' })
  await again.click()
  // By the keys too. The first step back again leaves one more to redo.
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuetext', '5 steps higher')
  await expect(again).toBeDisabled()
  await page.getByRole('textbox', { name: 'Its name' }).fill('Kaboom')
  await page.getByRole('button', { name: 'Keep it' }).click()
  await expect(page.locator('.rb-rule').first()).toContainText(/play sound ?Kaboom/)
  await page.keyboard.press('Escape')
  await undo(page, 'add a rule')
  await finder(page, 'Project')
  await expect(page.getByRole('listitem').filter({ hasText: /^Kaboom / })).toContainText('Made for this game')
})

test('change a sound everywhere, or keep the change as a new one', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await ruleThatPlays(page)
  await option(page, 'Jump').click()
  await page.getByRole('button', { name: 'Use Jump' }).click()
  await page.keyboard.press('Escape')
  const change = async () => {
    await finder(page, 'Sounds')
    await option(page, 'Jump').click()
    await page.getByRole('button', { name: 'Change this sound' }).click()
  }
  await change()
  await expect(page.getByRole('button', { name: 'Change it everywhere' })).toBeDisabled()
  await slider(page, 'Echo').focus()
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Keep as a new one' }).click()
  await undo(page, 'add the sound Jump 2')
  await change()
  await slider(page, 'Echo').focus()
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Change it everywhere' }).click()
  await expect(page.getByText('Jump is changed, everywhere it is used.')).toBeVisible()
  await undo(page, 'change the sound Jump')
  await expect(page.locator('.rb-rule').first()).toContainText(/play sound ?Jump/)
  // Open again, it is as it was left.
  await change()
  await expect(slider(page, 'Echo')).toHaveAttribute('aria-valuetext', '100%')
  // Esc goes back to the list, and then closes it.
  await page.keyboard.press('Escape')
  await expect(picker(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(picker(page)).toHaveCount(0)
})

test('rain goes round until it is stopped', async ({ page }) => {
  const ear = await ears(page)
  await begin(page, 'Moth Supper')
  await finder(page, 'Sounds')
  await page.getByRole('button', { name: 'Make a new one' }).click()
  await page.getByRole('button', { name: 'Rain' }).click()
  await expect.poll(ear.count).toBe(1)
  await expect.poll(ear.playing).toBe(1)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect.poll(ear.playing).toBe(0)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  // It does not go on when the maker closes, either.
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(ear.playing).toBe(1)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect.poll(ear.playing).toBe(0)
})

const bring = (page: Page, name: string, buffer: Uint8Array, mimeType = 'audio/wav') =>
  page.getByLabel('Sound file').setInputFiles([{ name, mimeType, buffer: Buffer.from(buffer) }])
test('a sound from a file: heard, used, and without its labels', async ({ page }) => {
  const ear = await ears(page)
  await begin(page, 'Moth Supper')
  await ruleThatPlays(page)
  await bring(page, 'my_dog.wav', labelledWav())
  await expect(page.getByRole('option', { selected: true })).toHaveAccessibleName(/^my dog\./)
  await expect.poll(ear.count).toBe(1)
  await page.getByRole('button', { name: 'Use my dog' }).click()
  await expect(page.locator('.rb-rule').first()).toContainText(/play sound ?my dog/)
  await page.keyboard.press('Escape')
  // The name of a kept file is the hash of its bytes.
  const { createHash } = await import('node:crypto')
  const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
  expect(await kept(page)).toContain(hash(plainWav))
  expect(await kept(page)).not.toContain(hash(labelledWav()))
  expect(Buffer.from(labelledWav()).includes(SECRET)).toBe(true)
  // Music has a gap of its own, and it takes files too. An MP3 under a wrong name is still an MP3.
  await page.keyboard.press('n')
  await page.keyboard.type('mothball touches crumb')
  await page.keyboard.press('Enter')
  await page.keyboard.type('play music')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'which music?' })).toBeFocused()
  await expect(option(page, 'Jump')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'From a file' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make a new one' })).toHaveCount(0)
  await bring(page, 'tune.wav', labelledMp3())
  await page.getByRole('button', { name: 'Use tune' }).click()
  expect(await kept(page)).toContain(hash(plainMp3))
})

test('a file that is no sound is refused in plain words, and changes nothing', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await finder(page, 'Sounds')
  const says = page.getByRole('dialog', { name: 'Sounds' }).getByRole('status')
  await bring(page, 'song.ogg', new TextEncoder().encode('OggS and more'), 'audio/ogg')
  await expect(says).toHaveText('song.ogg could not be read. Try a WAV or MP3 file.')
  await bring(page, 'cut.wav', plainWav.slice(0, 100))
  await expect(says).toHaveText('cut.wav is damaged, so it could not be read. Try another copy.')
  const odd = plainWav.slice()
  odd[20] = 2
  await bring(page, 'odd.wav', odd)
  await expect(says).toContainText('odd.wav is a kind of WAV we cannot play.')
  await expect(page.getByRole('group', { name: 'Just brought in' })).toHaveCount(0)
})

test('a sound dropped on the bench joins the game', async ({ page }) => {
  await begin(page, 'Moth Supper')
  const things = page.getByRole('navigation', { name: 'Things' }).getByRole('button')
  const before = await things.count()
  await things.filter({ hasText: 'Jumper' }).click()
  const chosen = page.getByText('Click to place Jumper.')
  await expect(chosen).toBeVisible()
  const bytes = [...plainWav]
  await page.evaluate((all) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([new Uint8Array(all)], 'bark.wav', { type: 'audio/wav' }))
    const it = { dataTransfer, bubbles: true, cancelable: true }
    document.querySelector('main')?.dispatchEvent(new DragEvent('drop', it))
  }, bytes)
  await expect(page.getByText('bark is in the game now. A rule can play it')).toBeVisible()
  await undo(page, 'add the sound bark')
  // What was in hand still is.
  await expect(chosen).toBeVisible()
  await expect(things).toHaveCount(before)
})

test('nothing points to what is not there yet', async ({ page }) => {
  const { details } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Find/ }).click()
  // The Shelf is there since then.
  await page.keyboard.type('shelf')
  await expect(page.getByRole('menuitem', { name: /^Shelf/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crumb' }).click()
  await details.getByRole('button', { name: 'Trait', exact: true }).click()
  await expect(
    page.getByRole('dialog', { name: 'Add a trait' }).getByRole('button', { name: /^Chaser/ }),
  ).toBeVisible()
  // Paths can be drawn since then.
  await expect(page.getByRole('button', { name: /^Path Follower/ })).toBeVisible()
})
