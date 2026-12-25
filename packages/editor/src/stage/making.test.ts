import { beforeEach, expect, test } from 'vitest'
import { goOn, type Job, making, placeWhenMade, whenInHand, whileMaking, whileMakingTiles } from './making.ts'

function later<T>() {
  let done: (made: T) => void = () => {}
  let job: Job | null = null
  const promise = new Promise<T>((resolve) => {
    done = resolve
  })
  return {
    work(now?: Job) {
      job = now ?? null
      return promise
    },
    done: (made: T) => done(made),
    attends: () => job?.attends(),
  }
}
let did: string[] = []
const click = (where: string) => placeWhenMade((thing) => did.push(`${thing} ${where}`))
const paint = (what: string) => whenInHand(() => did.push(what))
beforeEach(() => {
  did = []
})

test('with nothing being made, painting is done at once', () => {
  paint('press')
  expect(did).toEqual(['press'])
})
test('a click while a Thing is being made places it, in order, and Esc does not take that back', async () => {
  const star = later<string | null>()
  const made = whileMaking('Making Star', star.work)
  click('here')
  click('there')
  expect([did, making.get().words, star.attends()]).toEqual([[], 'Making Star', true])
  goOn()
  expect(star.attends()).toBe(false)
  star.done('star')
  await made
  expect([did, making.get().words]).toEqual([['star here', 'star there'], null])
})
test('a press that began before the Thing was there, and ends after, places it too', async () => {
  const star = later<string | null>()
  const made = whileMaking('Making Star', star.work)
  star.done('star')
  await made
  click('here')
  expect(did).toEqual(['star here'])
})
test('of two, each click is for the one chosen last, whichever comes first', async () => {
  const [star, key] = [later<string | null>(), later<string | null>()]
  const first = whileMaking('Making Star', star.work)
  click('a')
  const second = whileMaking('Making Key', key.work)
  expect(making.get().words).toBe('Making Key')
  click('b')
  key.done('key')
  await second
  expect(making.get().words).toBe('Making Star')
  star.done('star')
  await first
  expect(did).toEqual(['key b', 'star a'])
})
test('if nothing was made, the click does nothing else instead', async () => {
  const star = later<string | null>()
  const made = whileMaking('Making Star', star.work)
  click('here')
  star.done(null)
  await made
  click('after')
  const broken = whileMaking('Making Key', () => Promise.reject(new Error('no')))
  click('there')
  await expect(broken).rejects.toThrow('no')
  expect([did, making.get().words]).toEqual([[], null])
})
test('painting waits for tiles, and is dropped if the maker goes on', async () => {
  for (const goes of [false, true]) {
    did = []
    const tiles = later<boolean>()
    const made = whileMakingTiles('Making tiles', () => tiles.work())
    expect(making.get().tiles).toBe(true)
    paint('press')
    if (goes) goOn()
    tiles.done(true)
    await made
    expect(did).toEqual(goes ? [] : ['press'])
  }
})
