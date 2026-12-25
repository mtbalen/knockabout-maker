// A Look may say where its picture looks: spec 02, "Pointing and turning". The same game with a picture drawn another
// way must go the same way, and only the turn of the picture may differ.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { launch, sendHome, setProperty, stop, turnBetween, turnTo, wrapDegrees } from '../core/index.ts'
import { type Key, Play, room, type ThingPlan } from './testing.ts'

type Traits = NonNullable<ThingPlan['traits']>
type More = Partial<Pick<ThingPlan, 'facings' | 'faces'>> & { angle?: number }
const play = (traits: Traits, { angle, ...more }: More = {}) =>
  new Play(
    room({
      width: 4000,
      height: 4000,
      things: {
        Hero: { traits, ...more },
        Wall: { traits: { solid: {} }, box: [0, -400, 20, 800] },
      },
      copies: [
        ['Hero', 2000, 2000, angle === undefined ? {} : { angle }],
        ['Wall', 2300, 2000],
      ],
    }),
  )
const hero = (game: Play) => game.one('Hero')

type Act = (game: Play) => void
const act = (what: (game: Play) => void): Act => what
const ACTS: Record<string, (n: number) => Act> = {
  turn: (n) => act((game) => game.rule((w, p) => turnTo(w, p.one('Hero'), n))),
  launch: (n) => act((game) => game.rule((w, p) => launch(w, p.one('Hero'), n, 150))),
  home: () => act((game) => game.rule((w, p) => sendHome(w, p.one('Hero')))),
  stop: () => act((game) => game.rule((w, p) => stop(w, p.one('Hero')))),
  keys: (n) =>
    act((game) => {
      const keys = (['up', 'left', 'right', 'down'] as const).filter((_, i) => n & (1 << i)) as Key[]
      game.step(1 + (n % 9), keys)
    }),
}
const KINDS: Record<string, Traits> = {
  projectile: { projectile: { speed: 90, gravity: 100, turnToFace: true } },
  walker: { topDownMover: { turnToFace: true } },
  car: { car: {} },
  nothing: {},
}

describe('where a picture looks', () => {
  it.each(Object.keys(KINDS))('changes only the turn of the picture, never the way: %s', async (kind) => {
    const doings = fc.array(
      fc.record({ what: fc.constantFrom(...Object.keys(ACTS)), n: fc.integer({ min: 0, max: 359 }) }),
      { maxLength: 12 },
    )
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 359 }),
        fc.constantFrom(0, 90, 180, 270, 45),
        doings,
        (way, faces, all) => {
          const plain = play(KINDS[kind] ?? {}, { angle: way })
          const other = play(KINDS[kind] ?? {}, { angle: wrapDegrees(way - faces), faces })
          for (const { what, n } of all) {
            ACTS[what]?.(n)(plain)
            ACTS[what]?.(n)(other)
            const [a, b] = [hero(plain), hero(other)]
            expect(b.x).toBeCloseTo(a.x, 6)
            expect(b.y).toBeCloseTo(a.y, 6)
            expect(Math.abs(turnBetween(a.direction, b.direction))).toBeLessThan(1e-6)
            expect(Math.abs(turnBetween(a.angle, b.angle + faces))).toBeLessThan(1e-6)
            expect(b.facing).toBe(a.facing)
          }
        },
      ),
      { numRuns: 60 },
    )
  })
  it('sends a car that is drawn nose up where its nose points', () => {
    // As somebody sees it: turned by 90 it looks right.
    const game = play({ projectile: { speed: 60 } }, { faces: 270, angle: 90 }).step(60)
    expect(hero(game).x).toBeGreaterThan(2050)
    expect(hero(game).y).toBeCloseTo(2000, 6)
    expect(hero(play({ projectile: { speed: 60 } }, { angle: 90 }).step(60)).y).toBeGreaterThan(2050)
  })
  it('leaves the turn itself to a rule that sets it', () => {
    const game = play({}, { faces: 270 }).rule((w, p) => setProperty(w, p.one('Hero'), 'angle', 30))
    expect(hero(game).angle).toBe(30)
    const car = play({ car: {} }, { faces: 270 }).rule((w, p) => setProperty(w, p.one('Hero'), 'angle', 90))
    expect([hero(car).angle, hero(car).car?.heading]).toEqual([90, 0])
  })
  it('is of no use to a Look with several facings', () => {
    const game = play({}, { faces: 270, facings: 8 }).rule((w, p) => turnTo(w, p.one('Hero'), 90))
    expect(hero(game)).toMatchObject({ angle: 90, facing: 90 })
  })
})
