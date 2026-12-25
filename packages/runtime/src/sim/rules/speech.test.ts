// The speech box: spec 02 section 10, and 03 section 8.
import type { Expr } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import {
  act,
  add,
  compare,
  f,
  type GameWords,
  type Played,
  play,
  R,
  rule,
  type StepWords,
  set,
  when,
} from './kit.test.ts'

const miller = R('miller')
const say = (text: string, freeze = 'sceneWaits') => act('speech.say', { who: miller, text, freeze })
const ask = (name: string, choices: Expr[], freeze = 'sceneWaits') =>
  act('speech.ask', {
    who: miller,
    text: 'Pay the toll?',
    name,
    freeze,
    ...Object.fromEntries(choices.map((choice, i) => [`choice${i + 1}`, choice])),
  })
const starts = () => when('scene.starts')
const talk = (rules: GameWords['rules'], more: Partial<GameWords> = {}) =>
  play({
    things: { miller: {} },
    copies: [['m', 'miller']],
    values: { v_steps: 0, v_presses: 0, v_answer: 0, v_done: 0 },
    rules: [
      ...(rules ?? []),
      rule([], [add(1, 'v_steps')]),
      rule([when('input.pressed', { control: 'i_fire' })], [add(1, 'v_presses')]),
      rule([when('speech.finishes')], [add(1, 'v_done')]),
    ],
    ...more,
  })
const box = (game: Played) => game.world().speech.open?.text ?? null
const FIRE: StepWords = { held: ['fire'] }
/** Long enough for a new box to listen. */
const listen = (game: Played) => game.steps(9)

describe('the speech box', () => {
  it('opens at the end of the step, and freezes the scene until it is closed', async () => {
    const game = await talk([rule([starts()], [say('Good morning'), say('Bye')])])
    game.step()
    expect([box(game), game.value('v_steps')]).toEqual(['Good morning', 1])
    listen(game)
    expect(game.value('v_steps')).toBe(1)
    game.step(FIRE)
    expect([box(game), game.world().frozen]).toEqual(['Bye', true])
    // The scene stays frozen while one line follows another, and "finishes" waits for the last.
    listen(game)
    expect([game.value('v_steps'), game.value('v_done')]).toEqual([1, 0])
    game.step(FIRE)
    expect([box(game), game.value('v_steps')]).toEqual([null, 1])
    game.steps(3)
    expect([game.value('v_steps'), game.value('v_done'), game.value('v_presses')]).toEqual([4, 1, 0])
  })
  it('the talking finishes with the last line, not with each', async () => {
    const lines = [say('One', 'sceneCarriesOn'), say('Two', 'sceneCarriesOn')]
    const game = await talk([rule([starts()], lines)])
    game.step()
    listen(game)
    game.step(FIRE)
    listen(game)
    expect([box(game), game.value('v_done')]).toEqual(['Two', 0])
    game.step(FIRE)
    game.step()
    expect(game.value('v_done')).toBe(1)
  })
  it('ignores presses for 0.15 seconds', async () => {
    const game = await talk([rule([starts()], [say('Hello')])])
    game.step()
    game.steps(7)
    game.step(FIRE)
    expect(box(game)).toBe('Hello')
    game.step()
    game.step(FIRE)
    expect(box(game)).toBe(null)
  })
  it('a press in the first possible step counts', async () => {
    const game = await talk([rule([starts()], [say('Hello')])])
    game.step()
    game.steps(8)
    game.step(FIRE)
    expect(box(game)).toBe(null)
  })
  it('a button held since before does not move on', async () => {
    const game = await talk([rule([starts()], [say('Hello')])])
    game.steps(30, FIRE)
    expect(box(game)).toBe('Hello')
  })
  it('takes its own presses until they are let go, and leaves the rest, while the scene carries on', async () => {
    const released = rule([when('input.released', { control: 'i_fire' })], [add(1, 'v_answer')])
    const held = rule([when('input.held', { control: 'i_fire' })], [add(1, 'v_held')])
    const jump = rule([when('input.pressed', { control: 'i_jump' })], [add(1, 'v_jump')])
    const pointer = rule([when('pointer.held')], [add(1, 'v_pointer')])
    const names = ['v_steps', 'v_presses', 'v_answer', 'v_held', 'v_jump', 'v_pointer', 'v_done']
    const values = Object.fromEntries(names.map((name) => [name, 0]))
    const game = await talk(
      [rule([starts()], [say('Hello', 'sceneCarriesOn')]), released, held, jump, pointer],
      { values },
    )
    game.step()
    listen(game)
    expect(game.value('v_steps')).toBe(10)
    game.step({ held: ['jump'] })
    game.step(FIRE)
    expect([box(game), game.value('v_jump')]).toEqual([null, 1])
    // It is still down, but it was the box's press. So is the letting go.
    game.steps(3, FIRE)
    game.step()
    expect(['v_presses', 'v_held', 'v_answer', 'v_done'].map(game.value)).toEqual([0, 0, 0, 1])
    // The next press is the rules' own.
    game.steps(2, FIRE)
    game.step()
    expect(['v_presses', 'v_held', 'v_answer'].map(game.value)).toEqual([1, 2, 1])
  })
  it('a press anywhere moves on, and rules do not see it', async () => {
    const pressed = rule([when('pointer.pressed')], [add(1, 'v_answer')])
    const released = rule([when('pointer.released')], [add(1, 'v_answer')])
    const game = await talk([rule([starts()], [say('Hello', 'sceneCarriesOn')]), pressed, released])
    game.step()
    listen(game)
    const down = { pointer: { x: 5, y: 5, down: true } }
    game.step(down)
    expect(box(game)).toBe(null)
    game.step(down)
    game.step({ pointer: { x: 5, y: 5 } })
    expect(game.value('v_answer')).toBe(0)
    game.step(down)
    expect(game.value('v_answer')).toBe(1)
  })
  it('Player 2 may move it on too', async () => {
    const game = await talk([rule([starts()], [say('Hello')])])
    game.step()
    listen(game)
    game.step({ held: ['fire2'] })
    expect(box(game)).toBe(null)
  })
  it('up and down are the rules’ own while there is no question', async () => {
    const down = rule([when('input.pressed', { control: 'i_down' })], [add(1, 'v_answer')])
    const game = await talk([rule([starts()], [say('Hello', 'sceneCarriesOn')]), down])
    game.steps(12)
    game.step({ held: ['down'] })
    expect(game.value('v_answer')).toBe(1)
  })
})

describe('questions', () => {
  const answered = (name: string, choice: number, value: string) =>
    rule([when('speech.answered', { name, choice })], [add(1, value)])
  it('up and down choose among those that are there, without going round', async () => {
    const game = await talk([
      rule([starts()], [ask('Toll', ['', 'Yes', '', 'No'])]),
      answered('Toll', 4, 'v_answer'),
      answered('Toll', 2, 'v_presses'),
    ])
    game.step()
    const at = () => game.world().speech.highlight
    listen(game)
    expect(at()).toBe(2)
    game.step({ held: ['up'] })
    expect(at()).toBe(2)
    game.step({ held: ['down'] })
    expect(at()).toBe(4)
    game.steps(2, { held: ['down'] })
    expect(at()).toBe(4)
    game.step()
    game.step(FIRE)
    expect([box(game), game.value('v_answer')]).toEqual([null, 0])
    game.step()
    expect(['v_answer', 'v_presses', 'v_done'].map(game.value)).toEqual([1, 0, 1])
    expect(game.world().speech.choice).toBe(4)
    // It is a moment.
    game.steps(3)
    expect(game.value('v_answer')).toBe(1)
  })
  it('a press is not an answer, unless it was on a choice: then the page sends a reply', async () => {
    const game = await talk([
      rule([starts()], [ask('Toll', ['Yes', '', 'No'])]),
      answered('Toll', 3, 'v_answer'),
    ])
    game.step()
    listen(game)
    const reply = (to: number, answer: 'continue' | 1 | 2 | 3 | 4) =>
      game.step({ reply: { box: to, reply: answer } })
    game.step({ pointer: { x: 5, y: 5, down: true } })
    reply(9, 3)
    reply(1, 2)
    reply(1, 'continue')
    expect(box(game)).toBe('Pay the toll?')
    reply(1, 3)
    expect(box(game)).toBe(null)
    game.step()
    expect(game.value('v_answer')).toBe(1)
  })
  it('"continue" closes a plain line, if it is the right one', async () => {
    const game = await talk([rule([starts()], [say('One'), say('Two')])])
    game.step()
    listen(game)
    game.step({ reply: { box: 1, reply: 'continue' } })
    expect(box(game)).toBe('Two')
    listen(game)
    game.step({ reply: { box: 1, reply: 'continue' } })
    expect(box(game)).toBe('Two')
  })
  it('several in a row while the scene waits: each is answered in the first step after, and the last number stays', async () => {
    const game = await talk([
      rule([starts()], [ask('Toll', ['Yes', 'No']), ask('Tea', ['Yes', 'No'])]),
      answered('Toll', 1, 'v_answer'),
      rule(
        [when('speech.answered', { name: 'Tea', choice: 2 }), compare(f('[speech.choice]'), '=', 2)],
        [add(10, 'v_answer')],
      ),
      rule([when('speech.answered', { name: 'tea', choice: 2 })], [add(100, 'v_answer')]),
    ])
    game.step()
    listen(game)
    game.step(FIRE)
    listen(game)
    game.step({ held: ['down'] })
    game.step(FIRE)
    expect(game.value('v_answer')).toBe(0)
    game.steps(2)
    expect(game.value('v_answer')).toBe(11)
  })
  it('an answer that asks for more: it opens at once', async () => {
    const game = await talk([
      rule([starts()], [ask('Toll', ['Yes'])]),
      rule([when('speech.answered', { name: 'Toll', choice: 1 })], [say('Thank you')]),
    ])
    game.step()
    listen(game)
    game.step(FIRE)
    game.step()
    expect([box(game), game.world().speech.highlight]).toEqual(['Thank you', 1])
  })
  it('with no choice there, nothing is asked', async () => {
    const game = await talk([rule([starts()], [ask('Toll', [f('"" & ""')]), add(1, 'v_answer')])], {
      unfinished: true,
    })
    game.step()
    expect([box(game), game.said.map(({ code }) => code), game.value('v_answer')]).toEqual([
      null,
      ['noChoices'],
      1,
    ])
  })
})

describe('the queue', () => {
  it('one line for each Copy that speaks, with its words worked out when asked for', async () => {
    const game = await talk(
      [rule([starts()], [act('speech.say', { who: miller, text: f('"I am at " & [t_miller.x]') })])],
      {
        copies: [
          ['a', 'miller', { x: 1 }],
          ['b', 'miller', { x: 2 }],
        ],
      },
    )
    game.step()
    const { open, queue } = game.world().speech
    expect([open, ...queue]).toMatchObject([
      { box: 1, speaker: 1, text: 'I am at 1', waits: true, name: '', choices: [] },
      { box: 2, speaker: 2, text: 'I am at 2' },
    ])
  })
  it('holds 32; then the rule is stopped, and the host hears of it', async () => {
    const game = await talk([
      rule([starts()], [say('Hello')], { loop: { kind: 'repeat', times: 40 } }),
      rule([starts()], [set('v_answer', 5)]),
    ])
    game.step()
    expect([game.world().speech.queue.length, game.events, game.value('v_answer')]).toEqual([
      31,
      ['runaway.speech'],
      5,
    ])
  })
  it('"stop the talking" clears it all, and that is a finish', async () => {
    const game = await talk([
      rule([starts()], [say('One', 'sceneCarriesOn'), say('Two')]),
      rule([compare(f('[v_steps]'), '=', 3)], [act('speech.close')]),
      rule([when('speech.isOpen')], [add(1, 'v_answer')]),
    ])
    game.steps(3)
    expect([box(game), game.value('v_answer')]).toEqual(['One', 2])
    game.step()
    // For the rules below, nobody is talking any more. The box itself goes at the end of the step.
    expect([box(game), game.value('v_answer'), game.world().speech.queue.length]).toEqual([null, 2, 0])
    game.step()
    expect([game.value('v_done'), game.world().speech.choice]).toEqual([1, 0])
  })
  it('stop the talking, then say something: the new line opens', async () => {
    const game = await talk([
      rule([starts()], [say('One', 'sceneCarriesOn'), say('Two')]),
      rule([compare(f('[v_steps]'), '=', 2)], [act('speech.close'), say('Three')]),
    ])
    game.steps(3)
    expect([box(game), game.world().speech.queue.length, game.value('v_done')]).toEqual(['Three', 0, 0])
  })
  it('an answer given in the same step stands, though the talking is stopped', async () => {
    const game = await talk([
      rule([starts()], [ask('Toll', ['Yes'], 'sceneCarriesOn')]),
      rule([compare(f('[v_steps]'), '=', 10)], [act('speech.close')]),
      rule([when('speech.answered', { name: 'Toll', choice: 1 })], [add(1, 'v_answer')]),
    ])
    game.steps(10)
    game.step(FIRE)
    game.step()
    expect(game.value('v_answer')).toBe(1)
  })
  it('leaving the scene ends it', async () => {
    const game = await talk([rule([starts()], [say('One'), say('Two'), act('scene.go', { scene: 's_2' })])], {
      scenes: [{}],
    })
    game.steps(2)
    expect(game.world().speech).toMatchObject({ open: null, queue: [], nextBox: 3 })
  })
})
