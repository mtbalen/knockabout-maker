// The speech box: spec 02 section 10 and 03 section 8. Lines join the queue while rules run; see actions.ts.
import { usableControls } from '@knockabout/model'
import { type InputFrame, raise, type WorldFor } from '../core/index.ts'
import { ANSWERED } from './conditions.ts'

type World = WorldFor<'rules'>
type Line = NonNullable<World['speech']['open']>

/** Steps for which a new box ignores presses: 0.15 s, so that a tapped button does not skip a line. */
const DEAF = 9

/** The bits of these buttons, for both players. */
function bitsOf(world: World, ...roles: string[]): number {
  let bits = 0
  for (const { id, role } of usableControls(world.game.project.controls)) {
    if (role !== undefined && roles.includes(role)) bits |= world.game.controls.get(id) ?? 0
  }
  return bits
}
const isQuestion = (line: Line) => line.choices.length > 0
const canChoose = (line: Line, choice: number) => (line.choices[choice - 1] ?? '') !== ''

/** Phase 1, also while frozen. The open speech box takes its presses: see `taken`. */
export function takeSpeechInput(world: World, input: InputFrame): void {
  const { speech, taken } = world
  const now = world.input
  // A press the box took stays hidden until the button is let go, and so does the letting go.
  taken.controls &= (now.held & ~now.pressed) | now.released
  taken.pointer &&= (now.pointer.held && !now.pointer.pressed) || now.pointer.released
  const { open } = speech
  if (!open) return
  const question = isQuestion(open)
  const accept = bitsOf(world, 'action1')
  const mine = question ? accept | bitsOf(world, 'up', 'down') : accept
  taken.controls |= now.held & mine
  taken.pointer ||= now.pointer.held
  speech.openFor++
  if (speech.openFor < DEAF) return
  const { reply } = input
  const answer = reply?.box === open.box ? reply.reply : null
  if (!question) {
    const pressed = (now.pressed & accept) !== 0 || now.pointer.pressed
    if (pressed || answer === 'continue') speech.openFor = ANSWERED
    return
  }
  if ((now.pressed & bitsOf(world, 'up')) !== 0) moveHighlight(world, open, -1)
  if ((now.pressed & bitsOf(world, 'down')) !== 0) moveHighlight(world, open, 1)
  if (typeof answer === 'number' && canChoose(open, answer)) {
    speech.highlight = answer
    speech.openFor = ANSWERED
  } else if ((now.pressed & accept) !== 0) speech.openFor = ANSWERED
}
/** To the next choice that is there. It stops at the ends. */
function moveHighlight({ speech }: World, line: Line, by: 1 | -1): void {
  for (let choice = speech.highlight + by; choice >= 1 && choice <= line.choices.length; choice += by) {
    if (!canChoose(line, choice)) continue
    speech.highlight = choice
    return
  }
}

/** Phase 6, also while frozen. Opens and closes the box, and raises speech.answered and speech.finishes. */
export function commitSpeech(world: World, _input: InputFrame): void {
  const { speech } = world
  let closed = false
  if (speech.open && speech.openFor < 0) {
    if (speech.openFor === ANSWERED && isQuestion(speech.open)) {
      speech.choice = speech.highlight
      raise(world, 'speech.answered', null, speech.open.name, speech.choice)
    }
    speech.open = null
    speech.openFor = 0
    speech.highlight = 1
    closed = true
  }
  if (speech.open) return
  const next = speech.queue.shift()
  if (next) {
    speech.open = next
    speech.openFor = 0
    speech.highlight = Math.max(1, next.choices.findIndex((choice) => choice !== '') + 1)
  } else if (closed) raise(world, 'speech.finishes')
}
