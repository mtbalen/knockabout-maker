// "Somewhere in the scene" and "somewhere in the view": spec 02 section 10. Played with many seeds, because a place by
// chance is right once in a while by luck.
import { encodeCells, type ProjectDoc } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { bodyOf, type ReadCopy, type ReadWorld } from '../core/index.ts'
import { nextWord, seedStreams } from '../core/random.ts'
import { act, type GameWords, type Played, play, R, remove, rule, touches } from './kit.test.ts'

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1)
const room =
  (width: number, height: number, view = { width: 320, height: 240 }) =>
  (project: ProjectDoc) => {
    Object.assign(project.scenes[0] as object, { width, height })
    project.viewSize = view
  }
const make = (thing = 'star', where?: string) =>
  act('copy.createSomewhere', { thing: `t_${thing}`, ...(where ? { where } : {}) })
const move = (who = R('star'), where?: string) =>
  act('copy.moveSomewhere', { who, ...(where ? { where } : {}) })
const things: GameWords['things'] = {
  star: {},
  cat: { size: [40, 40] },
  wall: { traits: { solid: {} } },
}
const start = (words: Partial<GameWords>) => play({ things, rules: [], ...words })
async function first(words: Partial<GameWords>): Promise<Played> {
  const game = await start(words)
  game.step()
  return game
}
const box = (game: Played, copy: ReadCopy) => {
  const body = bodyOf(game.world() as ReadWorld, copy)
  if (!body) throw new Error('It has no shape.')
  return body
}
type Flat = { x0: number; y0: number; x1: number; y1: number }
const meet = (a: Flat, b: Flat) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const only = <T>(list: readonly T[]): T => {
  if (list.length !== 1) throw new Error(`There are ${list.length}.`)
  return list[0] as T
}

describe('somewhere in the scene', () => {
  it('is wholly inside, and reaches every part of it', async () => {
    const xs: number[] = []
    for (const seed of SEEDS) {
      const game = await first({ seed, edit: room(100, 60), rules: [rule([], [make('cat')])] })
      const { x0, y0, x1, y1 } = box(game, only(game.of('cat')))
      expect(Math.min(x0, y0, 100 - x1, 60 - y1)).toBeGreaterThanOrEqual(0)
      xs.push(x0)
    }
    expect(Math.min(...xs)).toBeLessThan(10)
    expect(Math.max(...xs)).toBeGreaterThan(50)
  })
  it('is in nothing Solid, not even in what stops only somebody else', async () => {
    // All of it but a strip of 24, and the Star is 16 across.
    const wall = { size: [136, 160] as [number, number], traits: { solid: { affects: 't_cat' } } }
    for (const seed of SEEDS) {
      const game = await first({
        seed,
        things: { ...things, wall },
        edit: room(160, 160),
        copies: [['w', 'wall', { x: 68, y: 80 }]],
        rules: [rule([], [make()])],
      })
      const star = only(game.of('star'))
      expect(meet(box(game, star), box(game, game.copy('w')))).toBe(false)
    }
  })
  it('is in no full tile', async () => {
    const edit = (project: ProjectDoc) => {
      room(128, 64)(project)
      project.tilesets.push({
        ...{ id: 'u_tiles', name: 'Tiles', image: 'a_none', view: 'flat', margin: 0, spacing: 0 },
        ...{ tileWidth: 32, tileHeight: 32, tiles: [{ shape: 'full', height: 32 }] },
      } as ProjectDoc['tilesets'][number])
      const layer = project.scenes[0]?.layers[0]
      if (!layer) throw new Error('There is no layer.')
      const cells = encodeCells([1, 1, 0, 1, 1, 1, 1, 1])
      layer.tiles = { tileset: 'u_tiles', columns: 4, rows: 2, cells }
    }
    for (const seed of SEEDS) {
      const game = await first({ seed, edit, rules: [rule([], [make()])] })
      const { x0, x1, y1 } = box(game, only(game.of('star')))
      expect([x0 >= 64, x1 <= 96, y1 <= 32]).toEqual([true, true, true])
    }
  })
  it('is not on whom the rule has picked, nor where the one just removed was', async () => {
    for (const seed of SEEDS) {
      const game = await start({
        seed,
        edit: room(100, 60),
        copies: [
          ['c', 'cat', { x: 20, y: 30 }],
          ['s', 'star', { x: 48, y: 30 }],
        ],
        rules: [rule([touches(R('cat'), R('star'))], [remove(R('star')), make()])],
      })
      game.step({ contacts: [['c', 's']] })
      const star = only(game.of('star').filter((copy) => !copy.removed))
      const old = { x0: 40, y0: 22, x1: 56, y1: 38 }
      expect(meet(box(game, star), box(game, game.copy('c')))).toBe(false)
      expect(meet(box(game, star), old)).toBe(false)
    }
  })
  it('is not on another of the same Thing, so three make three', async () => {
    for (const seed of SEEDS) {
      const game = await first({ seed, edit: room(120, 60), rules: [rule([], [make(), make(), make()])] })
      const [a, b, c] = game.of('star').map((copy): Flat => box(game, copy)) as [Flat, Flat, Flat]
      expect([meet(a, b), meet(b, c), meet(a, c)]).toEqual([false, false, false])
    }
  })
  it('one that moves leaves the place where it was, and keeps its serial', async () => {
    for (const seed of SEEDS) {
      const copies: GameWords['copies'] = [['s', 'star', { x: 24, y: 24 }]]
      const game = await first({ seed, edit: room(64, 48), copies, rules: [rule([], [move()])] })
      const now = box(game, game.copy('s'))
      expect(meet(now, { x0: 16, y0: 16, x1: 32, y1: 32 })).toBe(false)
      expect(Math.min(now.x0, now.y0, 64 - now.x1, 48 - now.y1)).toBeGreaterThanOrEqual(0)
    }
  })
  it('with no free place it takes the freest: beside a wall sooner than in it', async () => {
    let onCat = 0
    for (const seed of SEEDS) {
      const game = await start({
        seed,
        things: { ...things, wall: { size: [40, 40], traits: { solid: {} } } },
        edit: room(80, 40),
        copies: [
          ['w', 'wall', { x: 20, y: 20 }],
          ['c', 'cat', { x: 60, y: 20 }],
          ['s', 'star', { x: 60, y: 20 }],
        ],
        rules: [rule([touches(R('cat'), R('star'))], [make()])],
      })
      game.step({ contacts: [['c', 's']] })
      const star = game.of('star').at(-1) as ReadCopy
      if (!meet(box(game, star), box(game, game.copy('w')))) onCat++
    }
    expect(onCat).toBe(SEEDS.length)
  })
  it('one larger than the scene is centred, and one without a shape is a point inside', async () => {
    const more: GameWords['things'] = { ...things, mist: { shape: { kind: 'none' } } }
    const game = await first({
      things: more,
      edit: room(30, 100),
      rules: [rule([], [make('cat'), make('mist')])],
    })
    expect(only(game.of('cat')).x).toBe(15)
    const { x, y } = only(game.of('mist'))
    expect([x >= 0 && x <= 30, y >= 0 && y <= 100]).toEqual([true, true])
  })
  it('a new one is there as if it had been made there: that is its home', async () => {
    const game = await first({ edit: room(300, 200), rules: [rule([], [make()])] })
    const { x, y, home, before } = only(game.of('star'))
    expect([home.x, home.y, before.x, before.y]).toEqual([x, y, x, y])
    expect(x).not.toBe(0)
  })
  it('the same seed finds the same places, another seed others', async () => {
    const places = async (seed: number) => {
      const game = await start({ seed, edit: room(300, 200), rules: [rule([], [make(), move()])] })
      game.steps(5)
      return game.of('star').map(({ x, y }) => [x, y])
    }
    expect(await places(3)).toEqual(await places(3))
    expect(await places(3)).not.toEqual(await places(4))
  })
  it('in an isometric scene it is on the ground, beside the blocks that stand there, also for one that moves', async () => {
    for (const seed of SEEDS) {
      const game = await first({
        seed,
        isometric: true,
        things: { ...things, wall: { size: [60, 60], tall: 20, traits: { solid: {} } } },
        edit: room(90, 60),
        copies: [
          ['w', 'wall', { x: 30, y: 30 }],
          ['s', 'star', { x: 30, y: 30, height: 20 }],
        ],
        rules: [rule([], [move()])],
      })
      const star = game.copy('s')
      expect(star.height).toBe(0)
      expect(meet(box(game, star), box(game, game.copy('w')))).toBe(false)
    }
  })
  it('draws from the stream of the rules, and leaves that of the traits alone', async () => {
    const game = await first({ seed: 5, edit: room(300, 200), rules: [rule([], [make()])] })
    const fresh = seedStreams(5)
    expect(game.world().randomTraits).toEqual(fresh.traits)
    expect(game.world().randomRules).not.toEqual(fresh.rules)
  })
  it('hundreds in a crowd share what may be looked at, so a step stays short', async () => {
    const copies: GameWords['copies'] = Array.from({ length: 500 }, (_, i) => [`s${i}`, 'star', { x: i }])
    const game = await first({ seed: 5, edit: room(300, 300), copies, rules: [rule([], [move()])] })
    const { rules } = seedStreams(5)
    let drawn = 0
    while (drawn < 100_000 && rules.join() !== game.world().randomRules.join()) {
      nextWord(rules)
      drawn++
    }
    // Two numbers for each try: a million looks at 500, and one try each for the rest.
    expect(drawn).toBeGreaterThan(1000)
    expect(drawn).toBeLessThanOrEqual(2 * (1_000_000 / 500 + 500))
  })
  it('hundreds may move in one step', async () => {
    const copies: GameWords['copies'] = Array.from({ length: 400 }, (_, i) => [`s${i}`, 'star', { x: i }])
    const game = await first({ edit: room(1000, 800), copies, rules: [rule([], [move()])] })
    expect(game.events).toEqual([])
  })
})

describe('somewhere in the view', () => {
  const far = (project: ProjectDoc) => {
    room(2000, 1000, { width: 200, height: 100 })(project)
    Object.assign(project.scenes[0] as object, { cameraStart: { x: 1500, y: 700 } })
  }
  it('is wholly in what the camera shows; in the scene is anywhere', async () => {
    let elsewhere = 0
    for (const seed of SEEDS) {
      const game = await first({ seed, edit: far, rules: [rule([], [make('star', 'theView'), make('cat')])] })
      const { x0, y0, x1, y1 } = box(game, only(game.of('star')))
      expect(Math.min(x0 - 1400, y0 - 650, 1600 - x1, 750 - y1)).toBeGreaterThanOrEqual(0)
      const cat = only(game.of('cat'))
      if (cat.x < 1400 || cat.x > 1600) elsewhere++
    }
    expect(elsewhere).toBeGreaterThan(20)
  })
  it('in an isometric scene too, where the view is no rectangle on the ground', async () => {
    for (const seed of SEEDS) {
      const game = await first({
        seed,
        isometric: true,
        edit: far,
        rules: [rule([], [make('star', 'theView')])],
      })
      const { x, y } = only(game.of('star'))
      const { camera } = game.world()
      expect(Math.abs(x - y - camera.x)).toBeLessThanOrEqual(100)
      expect(Math.abs((x + y) / 2 - camera.y)).toBeLessThanOrEqual(50)
    }
  })
  it.each([false, true])(
    'with none of the scene in view, it is anywhere in the scene (%s)',
    async (isometric) => {
      const wall = { size: [150, 200] as [number, number], traits: { solid: {} } }
      for (const seed of SEEDS) {
        const game = await first({
          ...{ seed, isometric, things: { ...things, wall } },
          copies: [['w', 'wall', { x: 75, y: 100 }]],
          edit: (project) => {
            room(200, 200, { width: 100, height: 100 })(project)
            Object.assign(project.scenes[0] as object, { cameraStart: { x: 5000, y: 5000 } })
          },
          rules: [rule([], [make('star', 'theView')])],
        })
        const { x0, y0, x1, y1 } = box(game, only(game.of('star')))
        expect(Math.min(x0 - 150, y0, 200 - x1, 200 - y1)).toBeGreaterThanOrEqual(0)
      }
    },
  )
  it('a layer fixed to the screen has only the view', async () => {
    const main = { opacity: 100, visible: true, parallax: { x: 1, y: 1 } }
    const layers = [{ ...main, id: 'l_hud', name: 'hud', fixed: true }]
    for (const seed of SEEDS) {
      const game = await first({ seed, layers, edit: far, rules: [rule([], [make()])] })
      const { x, y } = only(game.of('star'))
      expect(x <= 200 && y <= 100).toBe(true)
    }
  })
})
