// How much of its neighbours on a page shows round a picture. The picture in the middle is quite empty, and those round it
// are full to their edges in strong colours, so whatever is drawn at all has come from them.
import type { Juice } from '@knockabout/model'
import { PADDING, PAGE, room } from '../../../src/presenter/render/pack.ts'
import { type Drawing, room as roomOf, solid } from './room.ts'
import { BACK, ok, play, type Rgb } from './shot.ts'

const COLOURS: Rgb[] = [
  [255, 0, 0],
  [0, 255, 0],
  [255, 255, 0],
  [255, 0, 255],
  [255, 255, 255],
  [0, 0, 0],
]
const ANGLES = [0, 90, 7, 33, 45, 61, 180]
const FLASH: Juice = {
  ...{ preset: 'hit', strength: 5 },
  parts: { shake: null, squash: null, flash: { colour: '#ffffff', seconds: 0.25 }, burst: null, sound: null },
}
/**
 * `shares`: sizes on the screen, as a share of the pixels on its page. Gives the most that any pixel is off, of 255.
 * `side` is that of the pictures: with 112 their rooms are no larger than they must be. `scale` is device pixels for each unit.
 */
export async function bleedAt(
  shares: readonly number[],
  flash = false,
  side = 112,
  density = 4,
  scale = density,
) {
  const k = scale / density
  const across = Math.floor(PAGE / room(side * k, PADDING))
  const isEmpty = (i: number) => Math.floor(i / across) === 1 && (i % across) % 3 === 1
  const names = Array.from({ length: across * 3 }, (_, i) => `p${String(i).padStart(3, '0')}`)
  const empty = names.filter((_, i) => isEmpty(i)).slice(0, 5)
  const pictures: Record<string, Drawing> = {}
  names.forEach((name, i) => {
    pictures[name] = isEmpty(i) ? [side, side, () => {}] : solid(side, side, COLOURS[i % 6] as Rgb)
  })
  const anchor = { x: side / density / 2, y: side / density / 2 }
  const made = await roomOf({
    pictures,
    looks: Object.fromEntries(names.map((name) => [name, { density, anchor }])),
    // Those round it are in the scene, so that they are loaded, but far from the view. The first shows that it flashes.
    copies: names.map((name, i) => ({ id: `c_${name}`, x: flash && i === 0 ? 20 : 9000, y: 160 })),
  })
  const game = await play(made.doc, made.files, { width: 320 * scale, height: 180 * scale })
  const copies = empty.map((name) => game.copy(`c_${name}`))
  const witness = game.copy('c_p000')
  const out: Record<string, number> = {}
  for (const share of shares) {
    let most = 0
    ANGLES.forEach((angle, turn) => {
      copies.forEach((copy, i) => {
        const n = turn * copies.length + i
        Object.assign(copy, {
          ...{ x: 80 + i * 48 + ((n * 0.37) % 1) / scale, y: 90 + ((n * 0.61) % 1) / scale, snap: true },
          ...{ size: share * 100, angle, flipX: n % 2 === 1, flipY: n % 3 === 1, onScreen: true },
        })
      })
      if (flash) {
        // No more than two flashes a second are shown.
        game.step(70)
        // Nor more than three at once.
        const all = [witness, ...copies.slice(0, 2)]
        game.step(1, (world) => {
          for (const copy of all) copy.onScreen = true
          world.juiceCues = all.map((copy) => ({
            ...{
              step: world.step,
              rule: 'r_1',
              action: `x${share}_${turn}`,
              copy: copy.serial,
              juice: FLASH,
            },
            ...{ x: copy.x, y: copy.y, height: 0, layer: copy.layer },
          }))
        })
      }
      const shot = game.draw(1)
      if (flash) ok('it flashes', shot.at(20 * scale, 160 * scale)[2] > 150)
      for (let y = 0; y < shot.height; y++)
        for (let i = (y * shot.width + 45 * scale) * 4; i < (y + 1) * shot.width * 4; i += 4)
          for (let c = 0; c < 3; c++)
            most = Math.max(most, Math.abs((shot.data[i + c] as number) - (BACK[c] as number)))
    })
    out[share] = most
  }
  game.end()
  return out
}
