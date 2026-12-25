// A frame whose page is our real player with simulated devices, or a liar. For tests.

import { type FromPlayer, readFromEditor, type ToPlayer } from '@knockabout/player/bridge'
import { makePlayer, type Player } from '../../../player/src/player.ts'
import { type Bed, testBed } from '../../../player/src/testing.ts'
import type { Frame } from './host.ts'

export interface FakeFrame extends Frame {
  /** The page has loaded. */
  load(): void
  /** What the page says, true or not. */
  say(message: unknown): void
  heard: ToPlayer[]
  removed: boolean
  /** Our end of the channel was closed. */
  closed(): boolean
  focused: number
  /** The page does not answer until it is false again. */
  stuck: boolean
}
/** `page` is told what the editor says. */
export function fakeFrame(page: (message: ToPlayer) => void = () => {}): FakeFrame {
  let run = () => {}
  const port = { onmessage: null, onmessageerror: null, closed: false } as unknown as MessagePort & {
    closed: boolean
  }
  port.close = () => {
    port.closed = true
  }
  const late: ToPlayer[] = []
  port.postMessage = (message: unknown) => {
    if (port.closed) return
    const read = readFromEditor(structuredClone(message))
    if (!read) throw new Error('The player would not know this.')
    frame.heard.push(read)
    if (frame.stuck) late.push(read)
    else queueMicrotask(() => page(read))
  }
  const frame: FakeFrame = {
    ...{ heard: [], removed: false, focused: 0, stuck: false },
    onLoad(next) {
      run = next
    },
    greet: () => port,
    focus() {
      frame.focused++
    },
    remove() {
      frame.removed = true
    },
    load: () => run(),
    closed: () => port.closed,
    say(message) {
      if (!port.closed) port.onmessage?.({ data: structuredClone(message) } as MessageEvent)
    },
  }
  return frame
}
export function playerFrame(): { frame: FakeFrame; bed: Bed } {
  const bed = testBed()
  const frame: FakeFrame = fakeFrame((message) => player.take(message))
  const player: Player = makePlayer(bed.runtime, (message: FromPlayer) => frame.say(message), bed.now)
  return { frame, bed }
}
/** Lets everything that waits for something else happen. */
export const settle = () => new Promise<void>((done) => setTimeout(done))
