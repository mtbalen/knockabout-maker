// Which answers say the opposite. That no wish of the lists gets one is in wishes.test.ts.
import { describe, expect, it } from 'vitest'
import { isOpposite } from './opposite.ts'
import type { Option } from './phrases.ts'

const say = (text: string): Option => ({
  key: '',
  text,
  pieces: [],
  chosen: { kind: 'step', word: '', with: {} },
})

describe('the opposite', () => {
  it.each([
    ['finish the game, the player has been beaten', 'end the game: won, saying “You win!”'],
    ['you win', 'end the game: lost, saying “Game over”'],
    ['show the crab', 'hide Crab'],
    ['crab is slower', "crab's speed is faster"],
    ['crab touches not the bat', 'Crab touches Bat'],
    ['knight wins', 'there is no Knight left'],
    ['crab is not still', 'Crab is not moving'],
    ['the apples are not all gone', 'there is no Apple left'],
    ['my lives is not all gone', 'Lives is 0'],
    ['close the door', 'mark that Door is open'],
    ['stop spinning the star', "change Star's angle by 10"],
    ['bat quits tailing the crab', 'move Bat to Crab'],
    ['score hasn’t got to 5', 'Score is at least 5'],
    ['the tree makes cakes', 'Tree touches Cake'],
  ])('of %s is %s', (typed, text) => expect(isOpposite(typed, say(text))).toBe(true))
  it.each([
    ['no more lives', 'Lives is 0'],
    ['crab is not moving anymore', 'Crab is not moving'],
    ['close the door', 'mark that Door is not open'],
    ['score is not less than 5', 'Score is at least 5'],
    ['you win', 'there is no Coin left'],
    ['say you win', 'Crab says “you win”'],
    ['stop the bat', 'stop Bat'],
    ['say never give up', 'Crab says “never give up”'],
    ['score gets to 5', 'Score is at least 5'],
    ['the player has been beaten', 'end the game: lost, saying “Game over”'],
  ])('of %s is not %s', (typed, text) => expect(isOpposite(typed, say(text))).toBe(false))
})
