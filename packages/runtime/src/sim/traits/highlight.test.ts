import { describe, expect, it } from 'vitest'
import { removeCopy, setTrait, setVisible } from '../core/index.ts'
import { type Key, Play, type RoomPlan, room } from './testing.ts'

const menu = (copies: RoomPlan['copies'], view: 'flat' | 'isometric' = 'flat', camera = { x: 320, y: 180 }) =>
  new Play(
    room({
      view,
      camera,
      things: {
        Button: { kind: 'button', box: [-20, -10, 40, 20] },
        Piece: { traits: { draggable: {} } },
        Hero: { traits: { topDownMover: {} } },
        Robot: { traits: { topDownMover: { controlledBy: 'rules' } } },
        Cover: { box: [-20, -20, 40, 40] },
      },
      copies,
    }),
  )
const pressed = (play: Play) => play.log.filter(({ id }) => id === 'button.pressed').map(({ copy }) => copy)

describe('the highlight', () => {
  it('starts on the highest button, then the furthest left; else on the first Draggable; else nowhere', () => {
    const start = (copies: RoomPlan['copies']) => menu(copies).world.highlight
    expect(
      start([
        ['Piece', 50, 20],
        ['Button', 300, 100],
        ['Button', 300, 60],
        ['Button', 200, 60],
      ]),
    ).toBe(4)
    expect(
      start([
        ['Cover', 50, 20],
        ['Piece', 300, 100],
        ['Piece', 300, 60],
      ]),
    ).toBe(2)
    expect(start([['Cover', 50, 20]])).toBeNull()
  })
  it('is off while a player walks', () => {
    expect(
      menu([
        ['Button', 300, 100],
        ['Hero', 10, 10],
      ]).world.highlight,
    ).toBeNull()
    expect(
      menu([
        ['Button', 300, 100],
        ['Robot', 10, 10],
      ]).world.highlight,
    ).toBe(1)
    const play = menu([
      ['Button', 300, 100],
      ['Hero', 10, 10],
    ])
    play.rule((world, p) => setTrait(world, p.one('Hero'), 'topDownMover', false)).step()
    expect(play.world.highlight).toBe(1)
  })
  it('passes over what is hidden or out of view, and moves on when its button goes', () => {
    const play = menu([
      ['Button', 300, 60],
      ['Button', 300, 100],
      ['Button', 300, 900],
    ])
    play.rule((world, p) => setVisible(world, p.one('Button'), false)).step()
    expect(play.world.highlight).toBe(2)
    play.rule((world, p) => removeCopy(world, p.one('Button', 1))).step()
    expect(play.world.highlight).toBeNull()
  })
  it('goes to the nearest one that way, one for each press', () => {
    const play = menu([
      ['Button', 100, 100],
      ['Button', 100, 160],
      ['Button', 102, 240],
      ['Button', 220, 104],
      ['Button', 400, 100],
    ])
    const go = (key: Key) => play.step(1).step(3, [key]).world.highlight
    expect([go('down'), go('down'), go('down')]).toEqual([2, 3, 3])
    expect([go('up'), go('up'), go('right'), go('right'), go('right')]).toEqual([2, 1, 4, 5, 5])
    expect([go('left'), go('left')]).toEqual([4, 1])
  })
  it('that way on the screen, in an isometric scene too', () => {
    // (100, 100) is the middle. (140, 60) lies to its right on the screen, (140, 140) below it.
    const play = menu(
      [
        ['Piece', 100, 100],
        ['Piece', 140, 60],
        ['Piece', 140, 140],
      ],
      'isometric',
      { x: 100, y: 100 },
    )
    expect(play.step(1).step(1, ['right']).world.highlight).toBe(2)
    play.step(1).step(1, ['left'])
    expect(play.step(1).step(1, ['down']).world.highlight).toBe(3)
  })
  it('stays on what it carries', () => {
    const play = menu([
      ['Piece', 100, 100],
      ['Piece', 200, 100],
    ])
      .step(1, ['action1'])
      .step(1)
      .step(1, ['right'])
    expect([play.world.highlight, play.one('Piece').x]).toEqual([1, 108])
  })
})

describe('the highlight, further', () => {
  it('goes when a player begins to walk', () => {
    const play = new Play(
      room({
        things: {
          Button: { kind: 'button', box: [-20, -10, 40, 20] },
          Hero: { traits: { topDownMover: {} }, off: ['topDownMover'] },
        },
        copies: [
          ['Button', 300, 100],
          ['Hero', 10, 10],
        ],
      }),
    )
    expect(play.world.highlight).toBe(1)
    play.rule((world, p) => setTrait(world, p.one('Hero'), 'topDownMover', true)).step()
    expect(play.world.highlight).toBeNull()
  })
  it('compares places on the screen, whatever layer they are on', () => {
    // The camera is far off, so the fixed one is seen left of the other although its x is less by 900.
    const play = menu(
      [
        ['Button', 1000, 800],
        ['Button', 100, 100, { layer: 'l_fixed' }],
      ],
      'flat',
      { x: 1050, y: 780 },
    )
    // On the screen: (270, 200) and (100, 100).
    expect(play.world.highlight).toBe(2)
    expect(play.step(1).step(1, ['right']).world.highlight).toBe(1)
    expect(play.step(1).step(1, ['up']).world.highlight).toBe(1)
    expect(play.step(1).step(1, ['left']).world.highlight).toBe(2)
  })
  it('hears either player', () => {
    const play = menu([
      ['Button', 100, 100],
      ['Button', 200, 100],
    ])
    expect(play.step(1).step(1, ['right2']).world.highlight).toBe(2)
    expect(play.step(1).step(1, ['left2']).world.highlight).toBe(1)
    expect(pressed(play.step(1).step(1, ['action12']))).toEqual([1])
  })
})

describe('pressing a button', () => {
  it('by pointer: once, only where it is, and through a picture on it', () => {
    const play = menu([
      ['Button', 100, 100],
      ['Cover', 100, 100],
      ['Hero', 10, 10],
    ])
    play.point({ x: 100, y: 130 }).point({ x: 100, y: 105, state: 'up' })
    expect(pressed(play)).toEqual([])
    play.point({ x: 100, y: 105 }).point({ x: 100, y: 105 })
    expect(pressed(play)).toEqual([1])
  })
  it('by Action 1 on the highlight', () => {
    const play = menu([
      ['Button', 100, 100],
      ['Button', 100, 160],
    ])
      .step(1, ['down'])
      .step(5, ['action1'])
    expect(pressed(play)).toEqual([2])
    expect(
      pressed(
        menu([
          ['Button', 100, 100],
          ['Hero', 10, 10],
        ]).step(5, ['action1']),
      ),
    ).toEqual([])
  })
  it('not when the speech box has taken the press', () => {
    const play = menu([['Button', 100, 100]])
    play.ask()
    expect(pressed(play.step(1, ['action1']).point({ x: 100, y: 100 }))).toEqual([])
  })
})

describe('a highlight that nobody sees', () => {
  const unseen = { unseen: true } as const
  it('is not pressed or moved, and nothing is picked up through it', () => {
    const play = menu([
      ['Button', 100, 100],
      ['Button', 200, 100],
    ])
    play.step(1, ['action1'], unseen).step(1, [], unseen).step(1, ['right'], unseen)
    expect([pressed(play), play.world.highlight]).toEqual([[], 1])
    // The next one, once it is seen.
    play.step(1).step(1, ['right']).step(1, ['action1'])
    expect(pressed(play)).toEqual([2])
    const piece = menu([['Piece', 100, 100]]).step(1, ['action1'], unseen)
    expect(piece.trait('Piece', 'draggable').readings.isHeld).not.toBe(true)
    expect(piece.step(1).step(1, ['action1']).trait('Piece', 'draggable').readings.isHeld).toBe(true)
  })
  it('does not stop a pointer', () => {
    const at = [{ id: 1, state: 'down' as const, x: 1600, y: 1600 }]
    expect(pressed(menu([['Button', 100, 100]]).step(1, [], { ...unseen, pointers: at }))).toEqual([1])
  })
})
