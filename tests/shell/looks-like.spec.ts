// Each ready-made picture looks like itself on the Stage, in every kind of new game. Not only that a Copy is there: what
// is drawn has the colours of the picture, and about as much of them. And nothing stands in for a missing picture.
import { begin } from './bench.ts'
import { expect, type Page, test } from './test.ts'

/** All that came later. These are looked at in one kind of game only: how a picture is drawn does not depend on it. */
const MORE = [
  ...[
    'Fisher',
    'Porter',
    'Cat',
    'Gull',
    'Fish',
    'Coin',
    'Heart',
    'Apple',
    'Shell',
    'Letter',
    'Bottle',
    'Lantern',
  ],
  ...[
    'Bell',
    'Boot',
    'Bucket',
    'Rope',
    'Door',
    'Chest',
    'Barrel',
    'Bench',
    'Ladder',
    'Lamp',
    'Stall',
    'Sign',
  ],
  ...['Arrow', 'Flag', 'House', 'Boat', 'Cloud', 'Puddle'],
]
/** The second pack, as many at once as there is room for. */
const WILDS = [
  'Knight Dragon Robot Slime Bat Spider Bee Snail Rocket Saucer Meteor Pebble',
  'Planet Laser Car Stone Grass Bridge Spikes Spring Flagpole Cave Cactus',
  'Mushroom Pine Gem Potion Sword Shield Scroll Cake Torch Bomb Switch',
].map((names) => names.split(' '))
const NAMES = ['Moth', 'Jumper', 'Mothball', 'Crab', 'Bubble', 'Ball', 'Star', 'Key', 'Crate', 'Tree']
interface Seen {
  /** Pixels that the new picture changed. */
  changed: number
  /** Of these, the part that has a colour of the picture. */
  like: number
  /** Pixels in the pink that the runtime draws for a missing picture. */
  pink: number
}
/** Compares two pictures of the page, in the page: Playwright brings nothing that reads a PNG. */
const compare = (page: Page, before: Buffer, after: Buffer, svg: string | null): Promise<Seen> =>
  page.evaluate(
    async ([a, b, drawing]) => {
      const read = async (address: string) => {
        const image = new Image()
        image.src = address
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const pen = canvas.getContext('2d') as CanvasRenderingContext2D
        pen.drawImage(image, 0, 0)
        return pen.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const [was, is] = [await read(`data:image/png;base64,${a}`), await read(`data:image/png;base64,${b}`)]
      const colours = new Map<string, [number, number, number, number]>()
      if (drawing) {
        const own = await read(drawing)
        for (let i = 0; i < own.length; i += 4) {
          const [r, g, blue, alpha] = own.slice(i, i + 4) as unknown as [number, number, number, number]
          // Part of a picture may be glass, so what is behind it counts too.
          if (alpha > 60)
            colours.set([r, g, blue, alpha].map((part) => part >> 4).join(), [r, g, blue, alpha / 255])
        }
      }
      const palette = [...colours.values()]
      const seen = { changed: 0, like: 0, pink: 0 }
      for (let i = 0; i < is.length; i += 4) {
        const [r, g, blue] = is.slice(i, i + 3) as unknown as [number, number, number]
        const far = (x: number, y: number, z: number) =>
          Math.max(Math.abs(r - x), Math.abs(g - y), Math.abs(blue - z))
        if (far(255, 64, 192) < 12) seen.pink++
        const back = [was[i], was[i + 1], was[i + 2]] as [number, number, number]
        if (far(...back) < 24) continue
        seen.changed++
        const over = (part: number, k: 0 | 1 | 2, alpha: number) => part * alpha + back[k] * (1 - alpha)
        if (palette.some(([x, y, z, a]) => far(over(x, 0, a), over(y, 1, a), over(z, 2, a)) < 20)) seen.like++
      }
      seen.like /= Math.max(1, seen.changed)
      return seen
    },
    [before.toString('base64'), after.toString('base64'), svg] as const,
  )

for (const [from, names] of [
  ['Empty', NAMES],
  ['Side-on', NAMES],
  ['From above', NAMES],
  ['Isometric', NAMES],
  ['Empty', MORE.slice(0, 15)],
  ['Empty', MORE.slice(15)],
  ...WILDS.map((names) => ['Empty', names] as const),
  ['Isometric', ['Stone', 'Grass', 'Bridge', 'Knight', 'Slime']],
  ['Isometric', ['Fisher', 'Coin', 'Door', 'House', 'Puddle']],
] as const)
  test(`${from}: each ready-made picture looks like itself on the Stage, and in Play: ${names[0]} and on`, async ({
    page,
  }) => {
    test.slow()
    const { floor } = await begin(page, from)
    const box = await floor.boundingBox()
    if (!box) throw new Error('There is no Stage')
    // Its foot, where the Stage says what is under the pointer, is left out.
    const clip = { x: box.x, y: box.y, width: box.width, height: box.height - 40 }
    // A message lies over the Stage and comes and goes, such as the offer to be Knight instead of Crab.
    await page.locator('.floating').evaluate((over: HTMLElement) => {
      over.style.visibility = 'hidden'
    })
    const shot = async () => {
      // Two the same in a row: nothing is on its way any more.
      let last = await page.screenshot({ clip })
      await expect
        .poll(
          async () => {
            const next = await page.screenshot({ clip })
            const same = next.equals(last)
            last = next
            return same
          },
          { intervals: [150], timeout: 10_000 },
        )
        .toBe(true)
      return last
    }
    let before = await shot()
    const wrong: Record<string, Seen> = {}
    for (const [i, name] of names.entries()) {
      await page.getByRole('button', { name: 'New', exact: true }).click()
      const button = page
        .getByRole('dialog', { name: 'New Thing' })
        .getByRole('button', { name, exact: true })
      const svg = await button.locator('img').getAttribute('src')
      await button.click()
      await page.mouse.click(
        box.x + box.width / 2 + ((i % 5) - 2) * 76,
        box.y + box.height / 2 + (names.length > 10 ? Math.floor(i / 5) * 100 - 100 : i < 5 ? -70 : 60),
      )
      await expect(page.getByRole('button', { name: new RegExp(`^Undo: place ${name}( 2)?$`) })).toBeVisible()
      await page.keyboard.press('Escape')
      await page.mouse.move(box.x + 4, box.y - 20)
      const after = await shot()
      const seen = await compare(page, before, after, svg)
      if (seen.pink > 0 || seen.changed < 80 || seen.like < 0.6) wrong[name] = seen
      before = after
    }
    expect(wrong).toEqual({})
    await page.getByRole('button', { name: /^Play/ }).click()
    await expect(page.locator('.play-pane')).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
    const playing = await page.locator('.play-pane iframe').screenshot()
    expect((await compare(page, playing, playing, null)).pink).toBe(0)
  })
